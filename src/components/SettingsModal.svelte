<script lang="ts">
  import { showSettingsModal, appSettings } from '../stores/appStore';
  import { api } from '../lib/api';
  import type { AppSettings } from '../lib/types';

  let isSaving = $state(false);
  let errorMsg = $state<string | null>(null);

  async function updateSetting(patch: Partial<AppSettings>) {
    const previous = $appSettings;
    const next: AppSettings = { ...previous, ...patch };
    appSettings.set(next);
    isSaving = true;
    errorMsg = null;

    try {
      const saved = await api.saveAppSettings(next);
      appSettings.set(saved);
    } catch (err: any) {
      appSettings.set(previous);
      errorMsg = err?.message || String(err);
    } finally {
      isSaving = false;
    }
  }

  async function minimizeNow() {
    errorMsg = null;
    try {
      await api.hideToTray();
      showSettingsModal.set(false);
    } catch (err: any) {
      errorMsg = err?.message || String(err);
    }
  }

  function handleBackdropKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      showSettingsModal.set(false);
    }
  }
</script>

<svelte:window onkeydown={handleBackdropKeydown} />

{#if $showSettingsModal}
  <div
    class="modal-backdrop"
    role="presentation"
    onclick={() => showSettingsModal.set(false)}
  >
    <div
      class="modal-dialog"
      style="max-width: 460px;"
      role="dialog"
      aria-modal="true"
      aria-label="应用设置"
      tabindex="-1"
      onclick={(e) => e.stopPropagation()}
      onkeydown={(e) => e.stopPropagation()}
    >
      <div class="modal-header">
        <span class="modal-title">应用设置</span>
        <button
          type="button"
          class="leaf-action-btn"
          onclick={() => showSettingsModal.set(false)}
          title="关闭"
        >×</button>
      </div>

      <div class="modal-body">
        <div class="settings-section-title">系统托盘</div>

        <div class="settings-list">
          <label class="setting-row">
            <span class="setting-label">启用系统托盘运行</span>
            <input
              type="checkbox"
              class="toggle-switch"
              checked={$appSettings.tray_enabled}
              disabled={isSaving}
              onchange={(e) =>
                updateSetting({ tray_enabled: (e.currentTarget as HTMLInputElement).checked })}
            />
          </label>

          <label class="setting-row" class:disabled={!$appSettings.tray_enabled}>
            <span class="setting-label">关闭窗口时最小化到托盘</span>
            <input
              type="checkbox"
              class="toggle-switch"
              checked={$appSettings.close_to_tray}
              disabled={isSaving || !$appSettings.tray_enabled}
              onchange={(e) =>
                updateSetting({ close_to_tray: (e.currentTarget as HTMLInputElement).checked })}
            />
          </label>

          <label class="setting-row" class:disabled={!$appSettings.tray_enabled}>
            <span class="setting-label">最小化窗口时隐藏到托盘</span>
            <input
              type="checkbox"
              class="toggle-switch"
              checked={$appSettings.minimize_to_tray}
              disabled={isSaving || !$appSettings.tray_enabled}
              onchange={(e) =>
                updateSetting({ minimize_to_tray: (e.currentTarget as HTMLInputElement).checked })}
            />
          </label>
        </div>

        {#if errorMsg}
          <div class="alert-error">
            {errorMsg}
          </div>
        {/if}
      </div>

      <div class="modal-footer">
        <button
          type="button"
          class="ctrl-btn"
          disabled={!$appSettings.tray_enabled || isSaving}
          onclick={minimizeNow}
        >
          隐藏到托盘
        </button>
        <button
          type="button"
          class="ctrl-btn primary"
          onclick={() => showSettingsModal.set(false)}
        >
          完成
        </button>
      </div>
    </div>
  </div>
{/if}
