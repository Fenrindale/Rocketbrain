import type { SchemaScopeState } from './rocketbrainSchemaScope.js';

export interface ConnectionTestDiagnostics {
	dbms: string; message: string; endpoint?: string; serverVersion?: string; sqlState?: string; code?: string;
}

export interface DataSourceOptions {
	readOnly: boolean; transaction: 'auto' | 'manual'; isolation: string; timeZone: string; keepAlive: boolean; keepAliveSeconds: number;
	autoDisconnect: boolean; autoDisconnectSeconds: number; startupScript: string; autoSync: boolean;
}

// The page SSH/SSL (src/db/data-source-network-page.js). `applies` is false for a database of this computer that no network leads to.
export interface DataSourceNetwork {
	applies: boolean; note?: string;
	tunnel?: { on: boolean; configuration: string; localPort: number; problem?: string }; configurations?: { id: string; label: string }[];
	/** `fixed` are the fields that something else decides, `note` says what the driver of the engine does, and `serverName` is there where the page asks for the name on the certificate. */
	tls?: { on: boolean; mode: string; ca: string; cert: string; key: string; serverName?: string; hasKeyPassword: boolean; modes: { value: string; label: string }[]; takesCertificate: boolean; fixed: string[]; note?: string };
	/** The data sources whose settings can be taken over. */
	copies?: { id: string; name: string; tunnel: boolean; tls: boolean }[];
}

// How Data Sources and Drivers opens: on a source, with a new one (of a driver, from a URL or from a file), or on another section.
export interface DataSourcesStart { place?: string; selectedId?: string; engine?: string; startAdd?: boolean; startDuplicate?: boolean; importFromClipboard?: boolean; url?: string; file?: string; section?: string; addDriver?: boolean; ddl?: boolean; ddlId?: string; ddlFrom?: string }

// A data source made of SQL files (docs/desktop-04820-ddl-data-source.md).
export interface DdlSourceState { id: string; name: string; files: string[]; dialect: string; autoSync: boolean; problem: string | null; dialects: string[]; layout: { files: string; root: string; qualify: string; place: string } }

export interface DataSourceDialogState {
	sessionId?: string;
	autoConsoleProfileIds?: string[];
	section: 'Data Sources' | 'Data Source Templates' | 'Clouds' | 'Drivers' | 'DDL Mappings'; tab: string;
	canBack?: boolean; canForward?: boolean;
	clouds?: unknown[]; ddlMappings?: unknown[];
	sectionAvailability?: { canAdd: boolean; reason?: string } | null;
	selectedId: string | null; driverId: string | null; selectedTemplateId?: string | null;
	selectedDriverId?: string | null;
	restricted: boolean; busy: boolean; appliedChanges: number;
	customJdbcRouteAvailable?: boolean;
	clipboardImport?: boolean;
	lastApply: { attempted: number; applied: number; partial: boolean; failed: boolean;
		connected?: boolean; connectionFailed?: boolean } | null;
	pendingConnection?: { id: string; revision: string | number; engine: string; draftId: string } | null;
	dataSources: { id: string; name: string; engine: string; dirty: boolean; created: boolean;
		hasSavedPassword: boolean; keepsPassword?: boolean; driverStatus?: 'ready' | 'missing' | 'changed' }[];
	ddlSources?: { id: string; name: string; dirty: boolean }[]; selectedDdl?: DdlSourceState;
	pendingRemovals?: string[];
	pendingSessionModeChanges?: { id: string; name: string; from: string; to: string }[];
	drivers: { id: string; name: string; referenceTier: string; dialogAdapter: string | null; legacyCommand: string | null;
		rocketbrainDialogStatus: string }[];
	customDrivers?: { id: string; name: string; dirty: boolean; created: boolean }[];
	templates?: { id: string; name: string; engine: string; created: boolean }[];
	selectedTemplate?: { id: string; revision: string; name: string; engine: string;
		profile: Record<string, unknown> } | null;
	pendingTemplateRemovals?: string[];
	selectedDriver?: { profile: { id: string; name: string; driverClass: string; jar: string;
		libraries: string[]; urlTemplate: string; user: string }; revision: string | null; created: boolean;
		versions?: { id: string; name: string; driverClass: string; jar: string;
			libraries: string[]; sha256: string; classpathFingerprint: string }[];
		selectedVersion?: string | null;
		test: { ok: boolean; database?: string; serverVersion?: string; product?: string;
			diagnostics?: ConnectionTestDiagnostics; problem?: { kind: string; message: string } } | null } | null;
	selected: { profile: Record<string, unknown>; revision: string | null; engine: string; passwordPolicy: string;
		hasSavedPassword: boolean; test: { ok: boolean; database?: string; serverVersion?: string; diagnostics?: ConnectionTestDiagnostics } | null;
		problems: { kind: string; message: string }[]; driverStatus?: 'ready' | 'missing' | 'changed';
		// What others can see of a connection to another computer, and the fields that the options of a URL decide.
		protection?: { level: 'choose' | 'open' | 'unchecked' | 'checked'; text: string }; urlFields?: string[];
		// Options (src/db/source-options.js), and which of them the engine knows.
		options?: DataSourceOptions; optionTraits?: { timeZone: boolean; isolation: boolean }; network?: DataSourceNetwork } | null;
	schemaSelection?: { available: boolean; sourceId: string; names: string[]; selected: string[];
		truncated: boolean; dirty: boolean; note?: string } | null;
	// Which schemas of another engine are read (rocketbrainSchemaScope.ts).
	schemaScope?: SchemaScopeState | null;
	// Default level of MySQL and MariaDB: 0 is Auto select.
	introspectionLevel?: number | null;
	passwordPolicies: { id: string; enabled: boolean }[];
	actions: { test: boolean; saveTemplate?: boolean; apply: boolean; ok: boolean; cancel: boolean };
	problem: { kind: string; message: string } | null;
}
