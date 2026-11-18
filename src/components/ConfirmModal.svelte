<script lang="ts">
  import { confirmState, resolveConfirm } from '../stores/appStore';

  function handleBackdropKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && $confirmState) {
      resolveConfirm(false);
    }
  }
</script>

<svelte:window onkeydown={handleBackdropKeydown} />

{#if $confirmState}
  <div
    class="modal-backdrop"
    style="z-index: 1200;"
    role="presentation"
    onclick={() => resolveConfirm(false)}
  >
    <div
      class="modal-dialog"
      style="max-width: 420px;"
      role="dialog"
      aria-modal="true"
      aria-label={$confirmState.title}
      tabindex="-1"
      onclick={(e) => e.stopPropagation()}
      onkeydown={(e) => e.stopPropagation()}
    >
      <div class="modal-header">
        <span class="modal-title">{$confirmState.title}</span>
        <button
          type="button"
          class="leaf-action-btn"
          onclick={() => resolveConfirm(false)}
          title="关闭"
        >×</button>
      </div>

      <div class="modal-body">
        <p style="font-size: 13px; line-height: 1.6; color: var(--text-primary); white-space: pre-line;">
          {$confirmState.message}
        </p>
      </div>

      <div class="modal-footer" style="justify-content: flex-end; gap: 8px;">
        <button type="button" class="ctrl-btn ghost" onclick={() => resolveConfirm(false)}>
          取消
        </button>
        <button
          type="button"
          class={$confirmState.danger ? 'ctrl-btn danger' : 'ctrl-btn primary'}
          onclick={() => resolveConfirm(true)}
        >
          {$confirmState.confirmText || '确认'}
        </button>
      </div>
    </div>
  </div>
{/if}
