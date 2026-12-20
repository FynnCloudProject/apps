export interface AppManifestAiToolParamItems {
  type: 'string' | 'integer' | 'number' | 'boolean'
}

export interface AppManifestAiToolParam {
  type: 'string' | 'integer' | 'number' | 'boolean' | 'array'
  description: string
  enum?: string[]
  items?: AppManifestAiToolParamItems
}

export interface AppManifestAiToolParameters {
  type: 'object'
  properties: Record<string, AppManifestAiToolParam>
  required?: string[]
}

export interface AppManifestAiTool {
  name: string
  description: string
  side_effect?: 'read' | 'write'
  requires_confirmation?: boolean
  parameters?: AppManifestAiToolParameters
}

export interface AppManifestAiToolsHook {
  endpoint: string
  tools: AppManifestAiTool[]
}

export interface AppManifestSearchHook {
  endpoint: string
  label?: string
  icon?: string
}

export interface AppManifestFileAction {
  id: string
  label: string
  extensions: string[]
  icon: string
  target: string
  mode?: 'navigate' | 'background' | 'modal'
  role?: 'open' | 'action'
  destination?: 'folder'
}

export interface AppManifestNewFileHook {
  id: string
  label: string
  extension?: string
  default_filename?: string
  icon: string
  target?: string
  mode?: 'navigate' | 'modal'
}

export interface AppManifestHooks {
  file_actions?: AppManifestFileAction[]
  new_file?: AppManifestNewFileHook[]
  search?: AppManifestSearchHook
  ai_tools?: AppManifestAiToolsHook
}

export interface AppManifestIntegration {
  app: string
  version: string
  optional?: boolean
  access?: 'read' | 'write'
}

export interface AppManifestWebhooks {
  endpoint?: string
  events: string[]
}

export interface AppManifestGateway {
  public_paths?: string[]
}

export interface AppManifestNative {
  oauth?: {
    redirect_uris: string[]
  }
  push?: {
    gateways: string[]
  }
}

export interface AppManifestUi {
  app_switcher?: boolean
  entrypoint?: string
  public_pages?: boolean
}

export interface AppManifestRuntime {
  image: string
  port?: number
  architectures?: string[]
  resources?: {
    memory?: string
    cpu?: number
  }
  healthcheck_path?: string
  read_only_rootfs?: boolean
  user?: string
  env?: Record<string, string>
  database?: boolean
}

export interface AppManifest {
  $schema?: string
  manifest_version?: number
  id?: string
  name?: string
  version?: string
  description?: string
  author?: string
  category?: string
  icon?: string
  gallery?: string[]
  compatibility?: {
    fynncloud?: string
  }
  runtime?: AppManifestRuntime
  ui?: AppManifestUi
  hooks?: AppManifestHooks
  permissions?: string[]
  integrations?: AppManifestIntegration[]
  webhooks?: AppManifestWebhooks
  gateway?: AppManifestGateway
  native?: AppManifestNative
  [key: string]: any
}

export interface CatalogAppRelease {
  version: string
  released_at: string | null
  compatibility?: {
    fynncloud?: string
  }
  image?: string
  digest?: string | null
  manifest: AppManifest
}

export interface AppLocaleFileAction {
  label: string
}

export interface AppLocaleNewFileHook {
  label?: string
  default_filename?: string
}

export interface AppLocaleSearchHook {
  label: string
}

export interface AppLocaleAITool {
  status_label?: string
  confirmation_title?: string
  confirm_label?: string
  field_labels?: Record<string, string>
}

export interface AppLocaleBundle {
  hooks: {
    file_actions?: Record<string, AppLocaleFileAction>
    new_file?: Record<string, AppLocaleNewFileHook>
    search?: AppLocaleSearchHook
    ai_tools?: Record<string, AppLocaleAITool>
  }
}

export interface CatalogApp {
  id: string
  name: string
  version: string
  released_at?: string | null
  description: string
  author: string
  category: string
  icon: string | null
  icon_url: string
  hero_url: string | null
  hero_dimensions: { width: number; height: number } | null
  gallery: string[]
  locales?: Record<string, string>
  readme_url: string | null
  image?: string
  digest?: string | null
  compatibility?: {
    fynncloud?: string
  }
  versions?: CatalogAppRelease[]
  permissions?: string[]
  hooks?: AppManifestHooks
  manifest: AppManifest
}

export interface Catalog {
  version: number
  updated_at: string
  total_apps: number
  featured?: string[]
  categories: string[]
  apps: CatalogApp[]
}

export interface InstalledAppInfo {
  id: string
  version: string
  status?: 'active' | 'disabled' | 'failed'
}

export interface HostHandshakePayload {
  version?: string
  theme?: 'dark' | 'light'
  primaryColor?: string
  installedApps?: InstalledAppInfo[]
}
