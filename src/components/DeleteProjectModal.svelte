<script lang="ts">
  import {
    showDeleteProjectModal,
    currentProject,
    deleteProjectById,
  } from '../stores/appStore';

  let isDeleting = $state(false);
  let errorMsg = $state<string | null>(null);

  function closeModal() {
    if (isDeleting) return;
    errorMsg = null;
    showDeleteProjectModal.set(false);
  }

  async function confirmDelete() {
    if (!$currentProject || isDeleting) return;
    isDeleting = true;
    errorMsg = null;
    try {
      await deleteProjectById($currentProject.id);
      showDeleteProjectModal.set(false);
    } catch (err: any) {
      errorMsg = err?.message || String(err);
    } finally {
      isDeleting = false;
    }
  }

  function handleBackdropKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && $showDeleteProjectModal) {
      closeModal();
    }
  }
</script>

<svelte:window onkeydown={handleBackdropKeydown} />

{#if $showDeleteProjectModal && $currentProject}
  <div
    class="modal-backdrop"
    role="presentation"
    onclick={closeModal}
  >
    <div
      class="modal-dialog"
      style="max-width: 420px;"
      role="dialog"
      aria-modal="true"
      aria-label="删除项目"
      tabindex="-1"
      onclick={(e) => e.stopPropagation()}
      onkeydown={(e) => e.stopPropagation()}
    >
      <div class="modal-header">
        <span class="modal-title">删除项目</span>
        <button
          type="button"
          class="leaf-action-btn"
          onclick={closeModal}
          disabled={isDeleting}
          title="关闭"
        >×</button>
      </div>

      <div class="modal-body">
        <p style="font-size: 13px; line-height: 1.6; color: var(--text-primary);">
          确定删除项目 <strong style="color: var(--status-danger);">「{$currentProject.name}」</strong> 吗？
        </p>
        <p style="font-size: 12px; line-height: 1.5; color: var(--text-secondary);">
          该操作将同步清理此项目下的接口、目录、环境配置与请求历史，无法恢复。
        </p>

        {#if errorMsg}
          <div class="alert-error">
            {errorMsg}
          </div>
        {/if}
      </div>

      <div class="modal-footer" style="justify-content: flex-end; gap: 8px;">
        <button
          type="button"
          class="ctrl-btn ghost"
          onclick={closeModal}
          disabled={isDeleting}
        >取消</button>
        <button
          type="button"
          class="ctrl-btn danger"
          disabled={isDeleting}
          onclick={confirmDelete}
        >
          {isDeleting ? '删除中...' : '确认删除'}
        </button>
      </div>
    </div>
  </div>
{/if}
