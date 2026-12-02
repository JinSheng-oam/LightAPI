import { writable, get } from 'svelte/store';
import { api } from '../lib/api';
import type {
  AppSettings,
  CanonicalFolder,
  CanonicalProject,
  CanonicalRequest,
  Environment,
  ExecuteResponseOutput,
  RequestHistory,
} from '../lib/types';

export const projects = writable<CanonicalProject[]>([]);
export const currentProject = writable<CanonicalProject | null>(null);

export const folders = writable<CanonicalFolder[]>([]);
export const requests = writable<CanonicalRequest[]>([]);
export const activeRequest = writable<CanonicalRequest | null>(null);
export const historyList = writable<RequestHistory[]>([]);

export const environments = writable<Environment[]>([]);
export const currentEnvironment = writable<Environment | null>(null);

export const activeResponse = writable<ExecuteResponseOutput | null>(null);
export const isExecuting = writable<boolean>(false);
export const executionError = writable<string | null>(null);

const THEME_STORAGE_KEY = 'lightapi.theme';
const LAST_PROJECT_KEY = 'lightapi.lastProjectId';
const LAST_REQUEST_MAP_KEY = 'lightapi.lastRequestMap';
const LAST_ENV_MAP_KEY = 'lightapi.lastEnvMap';
const REQUEST_SUBTAB_MAP_KEY = 'lightapi.requestSubTabMap';
const LAST_EDITOR_SUBTAB_KEY = 'lightapi.lastEditorSubTab';

export type EditorSubTab = 'params' | 'headers' | 'body' | 'auth';

function isEditorSubTab(val: unknown): val is EditorSubTab {
  return val === 'params' || val === 'headers' || val === 'body' || val === 'auth';
}

function readStorageString(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorageString(key: string, value: string | null) {
  try {
    if (value === null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, value);
    }
  } catch {}
}

function readStorageMap<T extends string>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStorageMap<T extends string>(key: string, map: Record<string, T>) {
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {}
}

export function getSavedEditorSubTab(requestId: string): EditorSubTab {
  const map = readStorageMap<EditorSubTab>(REQUEST_SUBTAB_MAP_KEY);
  const perReq = map[requestId];
  if (isEditorSubTab(perReq)) return perReq;
  const last = readStorageString(LAST_EDITOR_SUBTAB_KEY);
  return isEditorSubTab(last) ? last : 'params';
}

export function setSavedEditorSubTab(requestId: string, tab: EditorSubTab) {
  const map = readStorageMap<EditorSubTab>(REQUEST_SUBTAB_MAP_KEY);
  map[requestId] = tab;
  writeStorageMap(REQUEST_SUBTAB_MAP_KEY, map);
  writeStorageString(LAST_EDITOR_SUBTAB_KEY, tab);
}

function readInitialTheme(): 'dark' | 'light' {
  try {
    const cached = localStorage.getItem(THEME_STORAGE_KEY);
    if (cached === 'light' || cached === 'dark') return cached;
  } catch {}
  return 'dark';
}

function applyThemeToDom(next: 'dark' | 'light') {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', next);
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {}
}

const initialTheme = readInitialTheme();
applyThemeToDom(initialTheme);

export const theme = writable<'dark' | 'light'>(initialTheme);

export const showImportModal = writable<boolean>(false);
export const showEnvModal = writable<boolean>(false);
export const showNewProjectModal = writable<boolean>(false);
export const showDeleteProjectModal = writable<boolean>(false);
export const showSettingsModal = writable<boolean>(false);

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmText?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

export const confirmState = writable<ConfirmDialogState | null>(null);

export function askConfirm(options: {
  title: string;
  message: string;
  confirmText?: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    confirmState.set({ ...options, resolve });
  });
}

export function resolveConfirm(ok: boolean) {
  const current = get(confirmState);
  if (current) {
    confirmState.set(null);
    current.resolve(ok);
  }
}

export interface ToastState {
  text: string;
  type: 'info' | 'success' | 'error';
}

export const toastMessage = writable<ToastState | null>(null);
let toastTimer: ReturnType<typeof setTimeout> | null = null;

export function showToast(text: string, type: 'info' | 'success' | 'error' = 'info') {
  if (toastTimer) clearTimeout(toastTimer);
  toastMessage.set({ text, type });
  toastTimer = setTimeout(() => {
    toastMessage.set(null);
    toastTimer = null;
  }, 2800);
}

export const appSettings = writable<AppSettings>({
  theme: initialTheme,
  tray_enabled: true,
  close_to_tray: true,
  minimize_to_tray: false,
});

export async function setTheme(next: 'dark' | 'light') {
  theme.set(next);
  applyThemeToDom(next);

  const nextSettings: AppSettings = { ...get(appSettings), theme: next };
  appSettings.set(nextSettings);
  try {
    const saved = await api.saveAppSettings(nextSettings);
    appSettings.set(saved);
  } catch (e) {
    console.warn('Persist theme to backend failed:', e);
  }
}

export function selectRequest(req: CanonicalRequest | null) {
  activeRequest.set(req);
  activeResponse.set(null);
  executionError.set(null);
  if (req) {
    const map = readStorageMap<string>(LAST_REQUEST_MAP_KEY);
    map[req.project_id] = req.id;
    writeStorageMap(LAST_REQUEST_MAP_KEY, map);
  }
}

export function selectEnvironment(env: Environment | null) {
  currentEnvironment.set(env);
  if (env) {
    const map = readStorageMap<string>(LAST_ENV_MAP_KEY);
    map[env.project_id] = env.id;
    writeStorageMap(LAST_ENV_MAP_KEY, map);
  }
}

export async function selectProject(project: CanonicalProject | null) {
  currentProject.set(project);
  writeStorageString(LAST_PROJECT_KEY, project ? project.id : null);
  if (project) {
    await loadProjectDetails(project.id);
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Helper function to resolve variable placeholders e.g. {{baseUrl}}
export function resolveVariables(template: string, env: Environment | null): string {
  if (!env || !template) return template;
  let resolved = template;

  // 1. Resolve {{baseUrl}} from default base URL if present
  if (env.base_urls && env.base_urls.length > 0) {
    const defaultUrl = env.base_urls.find((u) => u.enabled)?.url || env.base_urls[0].url;
    const baseClean = defaultUrl.replace(/\/+$/, '');
    resolved = resolved.replace(/\{\{baseUrl\}\}/g, () => baseClean);
  }

  // 2. Resolve custom variables
  for (const v of env.variables.filter((v) => v.enabled && v.key.trim().length > 0)) {
    const pattern = new RegExp(`\\{\\{${escapeRegExp(v.key)}\\}\\}`, 'g');
    resolved = resolved.replace(pattern, () => v.value);
  }

  return resolved;
}

// App initialization loader
export async function loadInitialData() {
  try {
    const [list, loadedSettings] = await Promise.all([
      api.listProjects(),
      api.getAppSettings().catch(() => null),
    ]);
    if (loadedSettings) {
      const persistedTheme: 'dark' | 'light' = loadedSettings.theme === 'light' ? 'light' : 'dark';
      appSettings.set({ ...loadedSettings, theme: persistedTheme });
      theme.set(persistedTheme);
      applyThemeToDom(persistedTheme);
    }
    projects.set(list);

    if (list.length > 0) {
      const lastProjectId = readStorageString(LAST_PROJECT_KEY);
      const targetProject =
        (lastProjectId ? list.find((p) => p.id === lastProjectId) : undefined) || list[0];
      currentProject.set(targetProject);
      writeStorageString(LAST_PROJECT_KEY, targetProject.id);
      await loadProjectDetails(targetProject.id);
    } else {
      currentProject.set(null);
      folders.set([]);
      requests.set([]);
      historyList.set([]);
      selectRequest(null);
      environments.set([]);
      currentEnvironment.set(null);
    }
  } catch (e) {
    console.error('Failed to load initial data:', e);
  }
}

export async function loadProjectHistory(projectId: string) {
  try {
    const hList = await api.listHistory(projectId, 50);
    historyList.set(hList);
  } catch (e) {
    console.error('Failed to load project history:', e);
  }
}

export async function loadProjectDetails(projectId: string) {
  try {
    const [fList, rList, eList, hList] = await Promise.all([
      api.listFolders(projectId),
      api.listRequests(projectId),
      api.listEnvironments(projectId),
      api.listHistory(projectId, 50).catch(() => []),
    ]);

    folders.set(fList);
    requests.set(rList);
    environments.set(eList);
    historyList.set(hList);

    if (eList.length > 0) {
      const envMap = readStorageMap<string>(LAST_ENV_MAP_KEY);
      const lastEnvId = envMap[projectId];
      const targetEnv =
        (lastEnvId ? eList.find((e) => e.id === lastEnvId) : undefined) || eList[0];
      selectEnvironment(targetEnv);
    } else {
      selectEnvironment(null);
    }

    const reqMap = readStorageMap<string>(LAST_REQUEST_MAP_KEY);
    const lastReqId = reqMap[projectId];
    const targetReq =
      (lastReqId ? rList.find((r) => r.id === lastReqId) : undefined) || rList[0] || null;
    selectRequest(targetReq);
  } catch (e) {
    console.error('Failed to load project details:', e);
  }
}

export async function deleteProjectById(projectId: string) {
  await api.deleteProject(projectId);
  const remaining = get(projects).filter((p) => p.id !== projectId);
  projects.set(remaining);

  if (remaining.length > 0) {
    const nextProject = remaining[0];
    currentProject.set(nextProject);
    await loadProjectDetails(nextProject.id);
  } else {
    currentProject.set(null);
    folders.set([]);
    requests.set([]);
    historyList.set([]);
    selectRequest(null);
    environments.set([]);
    currentEnvironment.set(null);
  }
}

export async function loadSampleDemoProject() {
  try {
    const proj = await api.createProject('核心交易与支付网关（示例）');

    // 1. Create Environment
    const devEnv: Environment = {
      id: crypto.randomUUID(),
      project_id: proj.id,
      name: '开发环境 (Dev)',
      base_urls: [
        {
          key: 'gateway',
          url: 'https://httpbin.org',
          description: '主服务网关',
          enabled: true,
        },
      ],
      variables: [
        {
          key: 'apiKey',
          value: 'key_live_9921_mock_secret',
          is_secret: true,
          enabled: true,
          description: '身份认证密钥',
        },
        {
          key: 'apiVersion',
          value: 'v2',
          is_secret: false,
          enabled: true,
          description: 'API版本',
        },
      ],
      is_production: false,
    };
    await api.saveEnvironment(devEnv);

    // 2. Create Folders
    const folderUser: CanonicalFolder = {
      id: crypto.randomUUID(),
      project_id: proj.id,
      parent_id: null,
      name: '用户与鉴权中心',
      sort_order: 1,
    };
    const folderPay: CanonicalFolder = {
      id: crypto.randomUUID(),
      project_id: proj.id,
      parent_id: null,
      name: '交易与支付模块',
      sort_order: 2,
    };
    await api.saveFolder(folderUser);
    await api.saveFolder(folderPay);

    // 3. Create Requests
    const req1: CanonicalRequest = {
      id: crypto.randomUUID(),
      project_id: proj.id,
      folder_id: folderUser.id,
      name: '获取当前登录用户信息',
      method: 'GET',
      path: '{{baseUrl}}/get?userId=1001&scope=profile',
      description: '查询当前活跃用户的详细属性与权限角色',
      params: [
        { key: 'userId', value: '1001', enabled: true, param_type: 'query', description: '用户ID' },
        { key: 'scope', value: 'profile', enabled: true, param_type: 'query', description: '查询范围' },
      ],
      headers: [
        { key: 'Accept', value: 'application/json', enabled: true },
        { key: 'X-Api-Key', value: '{{apiKey}}', enabled: true, description: '调用凭据' },
      ],
      body: { mode: 'none', raw: null, form_data: [] },
      auth: { auth_type: 'none' },
      locally_modified: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const req2: CanonicalRequest = {
      id: crypto.randomUUID(),
      project_id: proj.id,
      folder_id: folderPay.id,
      name: '创建收单交易订单',
      method: 'POST',
      path: '{{baseUrl}}/post',
      description: '向收单通道发起一笔新的结算交易',
      params: [],
      headers: [
        { key: 'Content-Type', value: 'application/json', enabled: true },
        { key: 'X-Api-Key', value: '{{apiKey}}', enabled: true },
      ],
      body: {
        mode: 'raw-json',
        raw: JSON.stringify(
          {
            order_id: 'ORD-2026-X889',
            amount: 299.5,
            currency: 'CNY',
            channel: 'alipay_native',
            metadata: { user_id: 1001, ip: '127.0.0.1' },
          },
          null,
          2
        ),
        form_data: [],
      },
      auth: { auth_type: 'none' },
      locally_modified: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const req3: CanonicalRequest = {
      id: crypto.randomUUID(),
      project_id: proj.id,
      folder_id: null,
      name: '网关健康状态探针 (Health)',
      method: 'GET',
      path: 'https://httpbin.org/status/200',
      description: '零变量快速健康检查接口',
      params: [],
      headers: [],
      body: { mode: 'none', raw: null, form_data: [] },
      auth: { auth_type: 'none' },
      locally_modified: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    await Promise.all([
      api.saveRequest(req1),
      api.saveRequest(req2),
      api.saveRequest(req3),
    ]);

    await loadInitialData();
  } catch (e) {
    showToast(`加载示例项目失败: ${e}`, 'error');
  }
}
