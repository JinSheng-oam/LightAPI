<script lang="ts">
  import {
    currentProject,
    folders,
    requests,
    activeRequest,
    historyList,
    selectRequest,
    loadProjectHistory,
    askConfirm,
    showToast,
  } from '../stores/appStore';
  import { api } from '../lib/api';
  import type { CanonicalFolder, CanonicalRequest, HttpMethod, RequestHistory } from '../lib/types';

  let sidebarTab = $state<'tree' | 'history'>('tree');
  let searchQuery = $state('');
  let historyQuery = $state('');
  let selectedHistoryId = $state<string | null>(null);
  let collapsedFolders = $state<Record<string, boolean>>({});
  let showNewFolderInput = $state(false);
  let newFolderName = $state('');
  let editingFolderId = $state<string | null>(null);
  let editingFolderName = $state('');

  let filteredRequests = $derived(
    $requests.filter((r) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        r.name.toLowerCase().includes(q) ||
        r.path.toLowerCase().includes(q) ||
        r.method.toLowerCase().includes(q)
      );
    })
  );

  let filteredHistory = $derived(
    $historyList.filter((h) => {
      if (!historyQuery.trim()) return true;
      const q = historyQuery.toLowerCase();
      return (
        h.url_redacted.toLowerCase().includes(q) ||
        h.method.toLowerCase().includes(q) ||
        String(h.status).includes(q)
      );
    })
  );

  function getMethodClass(method: HttpMethod): string {
    const m = (typeof method === 'string' ? method : '').toUpperCase();
    return `method-tag method-${m}`;
  }

  function toggleFolder(folderId: string) {
    collapsedFolders[folderId] = !collapsedFolders[folderId];
  }

  async function submitNewFolder() {
    if (!$currentProject) return;
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      showNewFolderInput = false;
      return;
    }

    const folder: CanonicalFolder = {
      id: crypto.randomUUID(),
      project_id: $currentProject.id,
      parent_id: null,
      name: trimmed,
      sort_order: $folders.length + 1,
      source_id: null,
    };

    try {
      await api.saveFolder(folder);
      folders.update((list) => [...list, folder]);
      newFolderName = '';
      showNewFolderInput = false;
    } catch (e) {
      showToast(`创建目录失败: ${e}`, 'error');
    }
  }

  function startRenameFolder(event: MouseEvent, folder: CanonicalFolder) {
    event.stopPropagation();
    editingFolderId = folder.id;
    editingFolderName = folder.name;
  }

  async function commitRenameFolder(folder: CanonicalFolder) {
    const trimmed = editingFolderName.trim();
    editingFolderId = null;
    if (!trimmed || trimmed === folder.name) return;

    const updated: CanonicalFolder = { ...folder, name: trimmed };
    try {
      await api.saveFolder(updated);
      folders.update((list) => list.map((f) => (f.id === folder.id ? updated : f)));
    } catch (e) {
      showToast(`重命名目录失败: ${e}`, 'error');
    }
  }

  async function removeFolder(event: MouseEvent, folder: CanonicalFolder) {
    event.stopPropagation();
    const ok = await askConfirm({
      title: '删除目录',
      message: `确定删除目录「${folder.name}」吗？目录下的接口将移至根目录。`,
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteFolder(folder.id);
      folders.update((list) => list.filter((f) => f.id !== folder.id));
      requests.update((list) =>
        list.map((r) => (r.folder_id === folder.id ? { ...r, folder_id: null } : r))
      );
      if ($activeRequest?.folder_id === folder.id) {
        activeRequest.set({ ...$activeRequest, folder_id: null });
      }
    } catch (e) {
      showToast(`删除目录失败: ${e}`, 'error');
    }
  }

  async function createNewRequest(folderId: string | null = null) {
    if (!$currentProject) return;
    const newReq: CanonicalRequest = {
      id: crypto.randomUUID(),
      project_id: $currentProject.id,
      folder_id: folderId,
      name: '新接口',
      method: 'GET',
      path: '/api/example',
      params: [],
      headers: [],
      body: { mode: 'none', raw: '', form_data: [] },
      auth: { auth_type: 'none' },
      locally_modified: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    try {
      const saved = await api.saveRequest(newReq);
      requests.update((list) => [saved, ...list]);
      if (folderId) {
        collapsedFolders[folderId] = false;
      }
      selectRequest(saved);
    } catch (e) {
      showToast(`创建接口失败: ${e}`, 'error');
    }
  }

  async function deleteRequest(event: MouseEvent, req: CanonicalRequest) {
    event.stopPropagation();
    const ok = await askConfirm({
      title: '删除接口',
      message: `确定删除接口「${req.name}」吗？`,
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteRequest(req.id);
      requests.update((list) => list.filter((r) => r.id !== req.id));
      if ($activeRequest?.id === req.id) {
        selectRequest($requests[0] || null);
      }
    } catch (e) {
      showToast(`删除接口失败: ${e}`, 'error');
    }
  }

  function openHistoryRequest(item: RequestHistory) {
    selectedHistoryId = selectedHistoryId === item.id ? null : item.id;
    const matched = $requests.find((r) => r.id === item.request_id);
    if (matched) {
      selectRequest(matched);
    } else {
      showToast('该历史记录对应的接口已不存在', 'info');
    }
  }

  function formatHistoryBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatHistoryDateTime(iso: string): string {
    try {
      const d = new Date(iso);
      return d.toLocaleString('zh-CN', { hour12: false });
    } catch {
      return '';
    }
  }

  async function clearProjectHistory() {
    if (!$currentProject || $historyList.length === 0) return;
    try {
      await api.clearHistory($currentProject.id);
      historyList.set([]);
      showToast('已清空请求历史', 'info');
    } catch (e) {
      showToast(`清空历史失败: ${e}`, 'error');
    }
  }

  function formatHistoryTime(iso: string): string {
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString('zh-CN', { hour12: false });
    } catch {
      return '';
    }
  }
</script>

<aside class="sidebar">
  <div class="sidebar-header">
    <div class="sidebar-tabs" role="tablist" aria-label="侧边栏视图">
      <button
        type="button"
        role="tab"
        aria-selected={sidebarTab === 'tree'}
        class="sidebar-tab-btn"
        class:active={sidebarTab === 'tree'}
        onclick={() => (sidebarTab = 'tree')}
      >
        目录 <span class="sidebar-count">{filteredRequests.length}</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={sidebarTab === 'history'}
        class="sidebar-tab-btn"
        class:active={sidebarTab === 'history'}
        onclick={() => {
          sidebarTab = 'history';
          if ($currentProject) {
            void loadProjectHistory($currentProject.id);
          }
        }}
      >
        历史 <span class="sidebar-count">{$historyList.length}</span>
      </button>
    </div>

    {#if sidebarTab === 'tree'}
      <div style="display: flex; align-items: center; gap: 4px; flex-shrink: 0;">
        <button
          type="button"
          class="ctrl-btn ghost"
          style="height: 26px; width: 28px; padding: 0;"
          onclick={() => {
            showNewFolderInput = !showNewFolderInput;
            newFolderName = '';
          }}
          disabled={!$currentProject}
          title="新建目录"
          aria-label="新建目录"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/></svg>
        </button>
        <button
          type="button"
          class="ctrl-btn"
          style="height: 26px; padding: 0 8px; font-size: 11.5px; white-space: nowrap;"
          onclick={() => createNewRequest(null)}
          disabled={!$currentProject}
          title="新建接口"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          接口
        </button>
      </div>
    {:else}
      <button
        type="button"
        class="ctrl-btn ghost"
        style="height: 26px; padding: 0 8px; font-size: 11.5px; white-space: nowrap; flex-shrink: 0;"
        onclick={clearProjectHistory}
        disabled={!$currentProject || $historyList.length === 0}
        title="清空当前项目请求历史"
      >
        清空
      </button>
    {/if}
  </div>

  {#if sidebarTab === 'history'}
    <div class="sidebar-search">
      <div class="search-box">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input
          type="text"
          placeholder="搜索 URL、方法或状态码..."
          bind:value={historyQuery}
        />
      </div>
    </div>

    <div class="tree-container">
      {#if !$currentProject}
        <div style="padding: 36px 16px; color: var(--text-muted); font-size: 12px; text-align: center;">
          暂未选择项目
        </div>
      {:else if filteredHistory.length === 0}
        <div style="padding: 36px 16px; color: var(--text-muted); font-size: 12px; text-align: center;">
          {historyQuery.trim() ? '无匹配历史记录' : '暂无请求执行记录'}
        </div>
      {:else}
        {#each filteredHistory as item}
          <button
            type="button"
            class="history-item"
            class:active={selectedHistoryId === item.id}
            onclick={() => openHistoryRequest(item)}
            title={item.url_redacted}
          >
            <div class="history-item-top">
              <div style="display: flex; align-items: center; gap: 6px; min-width: 0;">
                <span class={getMethodClass(item.method)}>{item.method}</span>
                <span
                  class="history-status"
                  class:ok={item.status >= 200 && item.status < 300}
                  class:warn={item.status >= 300 && item.status < 400}
                  class:err={item.status >= 400 || item.status === 0}
                >
                  {item.status || 'ERR'}
                </span>
                <span class="history-meta">{item.duration_ms}ms</span>
              </div>
              <span class="history-meta">{formatHistoryTime(item.requested_at)}</span>
            </div>
            <div class="history-url mono">{item.url_redacted}</div>
          </button>

          {#if selectedHistoryId === item.id}
            <div class="history-detail-card">
              <div class="history-detail-meta">
                <span>状态: {item.status || 'ERR'}</span>
                <span>耗时: {item.duration_ms} ms</span>
                <span>大小: {formatHistoryBytes(item.size_bytes)}</span>
              </div>
              <div class="history-detail-meta">
                <span>时间: {formatHistoryDateTime(item.requested_at)}</span>
              </div>
              <div class="history-detail-url mono">{item.url_redacted}</div>
              {#if item.error_code}
                <div style="color: var(--status-danger); font-size: 11px;">错误: {item.error_code}</div>
              {/if}
            </div>
          {/if}
        {/each}
      {/if}
    </div>
  {:else}
  {#if showNewFolderInput && $currentProject}
    <div class="new-folder-bar">
      <input
        type="text"
        class="ctrl-input"
        style="flex: 1; height: 26px; font-size: 12px;"
        placeholder="输入目录名称，回车确认"
        bind:value={newFolderName}
        onkeydown={(e) => {
          if (e.key === 'Enter') submitNewFolder();
          if (e.key === 'Escape') showNewFolderInput = false;
        }}
      />
      <button type="button" class="ctrl-btn primary" style="height: 26px; padding: 0 8px; font-size: 11.5px;" onclick={submitNewFolder}>
        确定
      </button>
    </div>
  {/if}

  <div class="sidebar-search">
    <div class="search-box">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
      <input
        type="text"
        placeholder="搜索名称、路径或方法..."
        bind:value={searchQuery}
      />
    </div>
  </div>

  <div class="tree-container">
    {#if !$currentProject}
      <div style="padding: 36px 16px; color: var(--text-muted); font-size: 12px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 6px;">
        <span>暂未选择项目</span>
      </div>
    {:else if filteredRequests.length === 0 && ($folders.length === 0 || searchQuery.trim())}
      <div style="padding: 36px 16px; color: var(--text-muted); font-size: 12px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 8px;">
        <span>{searchQuery.trim() ? '无匹配接口' : '当前项目暂无接口'}</span>
        {#if !searchQuery.trim()}
          <button
            type="button"
            class="ctrl-btn"
            style="height: 26px; font-size: 11.5px;"
            onclick={() => createNewRequest(null)}
          >
            + 新建接口
          </button>
        {/if}
      </div>
    {:else}
      {#each $folders as folder}
        {@const folderReqs = filteredRequests.filter((r) => r.folder_id === folder.id)}
        {@const showFolder = !searchQuery.trim() || folderReqs.length > 0 || folder.name.toLowerCase().includes(searchQuery.trim().toLowerCase())}
        {#if showFolder}
          <div class="tree-node">
            <div class="folder-header">
              {#if editingFolderId === folder.id}
                <input
                  type="text"
                  class="ctrl-input"
                  style="flex: 1; height: 22px; font-size: 12px; padding: 0 6px;"
                  bind:value={editingFolderName}
                  onblur={() => commitRenameFolder(folder)}
                  onkeydown={(e) => {
                    if (e.key === 'Enter') commitRenameFolder(folder);
                    if (e.key === 'Escape') editingFolderId = null;
                  }}
                />
              {:else}
                <button
                  type="button"
                  class="folder-toggle-btn"
                  onclick={() => toggleFolder(folder.id)}
                  ondblclick={(e) => startRenameFolder(e, folder)}
                  title="点击展开/收起，双击重命名"
                >
                  <svg
                    class="folder-chevron"
                    class:collapsed={collapsedFolders[folder.id]}
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <polyline points="6 9 12 15 18 9"/>
                  </svg>
                  <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">{folder.name}</span>
                </button>
              {/if}

              <div class="folder-right">
                <span class="folder-count">{folderReqs.length}</span>
                <div class="folder-actions">
                  <button
                    type="button"
                    class="leaf-action-btn"
                    title="在此目录下新建接口"
                    onclick={(e) => {
                      e.stopPropagation();
                      createNewRequest(folder.id);
                    }}
                  >+</button>
                  <button
                    type="button"
                    class="leaf-action-btn"
                    title="重命名目录"
                    onclick={(e) => startRenameFolder(e, folder)}
                  >✎</button>
                  <button
                    type="button"
                    class="leaf-action-btn"
                    title="删除目录"
                    onclick={(e) => removeFolder(e, folder)}
                  >×</button>
                </div>
              </div>
            </div>
            {#if !collapsedFolders[folder.id]}
              <div class="folder-children">
                {#each folderReqs as req}
                  <div
                    class="api-leaf"
                    class:active={$activeRequest?.id === req.id}
                    role="button"
                    tabindex="0"
                    onclick={() => selectRequest(req)}
                    onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && selectRequest(req)}
                  >
                    <div class="api-leaf-main">
                      <span class={getMethodClass(req.method)}>{req.method}</span>
                      <span class="api-leaf-title" title="{req.name} ({req.path})">{req.name}</span>
                    </div>
                    <button
                      type="button"
                      class="leaf-action-btn"
                      title="删除接口"
                      onclick={(e) => deleteRequest(e, req)}
                    >
                      ×
                    </button>
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        {/if}
      {/each}

      {@const rootReqs = filteredRequests.filter((r) => !r.folder_id)}
      {#if rootReqs.length > 0}
        <div>
          {#each rootReqs as req}
            <div
              class="api-leaf"
              class:active={$activeRequest?.id === req.id}
              role="button"
              tabindex="0"
              onclick={() => selectRequest(req)}
              onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && selectRequest(req)}
            >
              <div class="api-leaf-main">
                <span class={getMethodClass(req.method)}>{req.method}</span>
                <span class="api-leaf-title" title="{req.name} ({req.path})">{req.name}</span>
              </div>
              <button
                type="button"
                class="leaf-action-btn"
                title="删除接口"
                onclick={(e) => deleteRequest(e, req)}
              >
                ×
              </button>
            </div>
          {/each}
        </div>
      {/if}
    {/if}
  </div>
  {/if}
</aside>
