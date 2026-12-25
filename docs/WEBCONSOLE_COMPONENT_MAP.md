# Webconsole component map

Detailed runtime and dependency map for the current source under
`frontend/packages/webconsole`. Styling-only imports, tests, assets, and
documentation are omitted from runtime charts; supporting source files are
listed below.

## Runtime and ownership map

```mermaid
flowchart TD
  Main["main.tsx"] -->|mounts| App["App.tsx"]
  App -->|owns provider selection/lifecycle| ProviderFactory["createStandProvider"]
  App -->|dashboardOpen| Dashboard["DashboardPage"]
  App -->|otherwise| ConnectionPage["StandConnectionPage"]
  ConnectionPage -->|shared entry shell| Entry["EntryScreen"]
  ConnectionPage -->|open live/demo| App
  Dashboard --> Canvas["DashboardCanvas"]
  Dashboard --> Menu["ConsoleMenu"]
  Dashboard --> Status["StatusBar"]
  Dashboard --> LayoutActions["useLayoutConfigurationActions"]
  Dashboard --> Fullscreen["useDashboardFullscreen"]
  Menu -->|user intents| Dashboard
  LayoutActions -->|snapshot/apply API| Canvas
  Canvas -->|module membership/content| Content["ModuleContent"]
  Canvas -->|geometry lifecycle| Layout["useDashboardLayout / dashboardLayout"]
  Canvas --> Floating["FloatingModule"]
  Floating --> Window["ModuleWindow"]
  Window --> Content
  Content --> Modules["Registered feature modules"]
  Content --> Placeholder["Placeholder fallback"]
  Modules --> Frame["ModuleFrame"]

  ProviderFactory -->|Live: singleton GDT + controller| Live["Live StandProvider"]
  ProviderFactory -->|Demo: local GDT + controller + simulator| Demo["Demo StandProvider"]
  Live -->|table, origin, controller| Canvas
  Demo -->|table, origin, controller| Canvas
  Modules -->|operator actions/reports| Controller["UIController"]
  Demo --> DemoSimulator["GdtDemoStand"]
  DemoSimulator -->|local command responses/reports| Demo

  Modules -->|resolve binding aliases + subscribe| TopicSubscription["topicSubscription.ts"]
  TopicSubscription -->|get alias target| SelectedGDT["Selected GlobalDataTable"]
  PidSource["diagramDataSource"] -->|direct topic subscriptions| SelectedGDT
  Pending["pendingCommandSource"] -->|direct request/response subscriptions| Live
  StatusSource["statusSource"] -->|direct subscriptions| Live
  Modules --> Protocol["protocol topic names / decoders"]
  Controller --> Protocol
  DemoSimulator --> Protocol
  Status --> StatusSource
  Status --> Pending
  Status --> Controller

  Layout --> ActiveStorage["layoutStorage / localStorage"]
  LayoutActions --> NamedStorage["layoutConfigurations / localStorage"]
  Modules --> ModuleStorage["per-instance telemetry/graph localStorage"]
```

`App` starts in Live mode and constructs a `StandProvider` while showing
`StandConnectionPage`. The page uses `EntryScreen` as its visual shell and
offers separate actions to open the Live dashboard or Demo mode. The
dashboard's connection action returns to the connection page and selects Live.
`App` owns provider disposal. Live uses the package singleton `GDT`; Demo owns
an isolated table using `TransportNothing` and a `GdtDemoStand`.

`DashboardPage` composes the canvas, menu, status bar, layout actions, and
fullscreen hook. The canvas owns module membership and feature refs/settings.
`useDashboardLayout` owns interaction state and active geometry persistence;
`dashboardLayout` owns the catalog and pure geometry rules. `FloatingModule`
adapts drag/resize, `ModuleWindow` owns popup/dock lifecycle, and `ModuleFrame`
provides shared panel chrome.

## Component and interface-level map

```mermaid
flowchart LR
  subgraph boot["Startup and pages"]
    Main["main.tsx"]
    App["App"]
    DashboardPage["DashboardPage"]
    Entry["EntryScreen"]
    ConnectionPage["StandConnectionPage"]
    Fullscreen["useDashboardFullscreen"]
  end
  subgraph ui["Shared UI"]
    Canvas["DashboardCanvas"]
    Content["ModuleContent"]
    Menu["ConsoleMenu"]
    Status["StatusBar"]
    Brand["BrandMark"]
    Floating["FloatingModule"]
    Window["ModuleWindow"]
    WindowContext["moduleWindowContext"]
    WindowSource["moduleWindowSource"]
    Frame["ModuleFrame"]
    BindingEditor["GdtTopicSelector"]
    ConsoleButton["ConsoleButton"]
    SettingsSection["SettingsSection"]
    SettingsPanel["SettingsPanel"]
  end
  subgraph feature["Feature components and hooks"]
    DemoPanel["DemoStandModule"]
    ControlsPanel["ModeControlsModule"]
    EventsPanel["OperatorEventsModule"]
    PidPanel["PIDModule / DiagramPanel"]
    PidSource["diagramDataSource"]
    TelemetryPanel["TelemetryModule"]
    TelemetryHook["useGdtTelemetryRows"]
    GraphPanel["TimeSeriesGraphModule"]
    GraphHook["useGdtGraphLines"]
    GraphPlot["GraphPlot"]
    GraphEditor["GraphTraceEditor"]
    GraphSettingsPanel["GraphSettingsPanel"]
    Placeholder["PlaceholderModule"]
  end
  subgraph layout["Layout and persistence"]
    LayoutHook["useDashboardLayout"]
    LayoutModel["dashboardLayout"]
    ActiveStorage["layoutStorage"]
    LayoutConfig["layoutConfigurations"]
    LayoutActions["useLayoutConfigurationActions"]
  end
  subgraph provider["Provider and controller"]
    ProviderFactory["createStandProvider"]
    Provider["StandProvider"]
    GdtController["createGdtStandController"]
    Controller["UIController"]
    TopicController["TopicUIController"]
    DemoSimulator["GdtDemoStand"]
    SimulatorContract["DemoStandSimulator"]
    EventLog["OperatorEventLog"]
    EventContracts["OperatorEventReader / OperatorEventWriter"]
    TopicContracts["TopicReader / TopicWriter"]
  end
  subgraph data["Direct-topic data layer"]
    TopicSubscription["topicSubscription"]
    TopicAccess["topicAccess"]
    BindingType["GdtTopicBinding"]
    DemoTopics["createDemoGdtProvider"]
    StatusSource["statusSource"]
    CommLog["communicationLogSource"]
    PendingSource["pendingCommandSource"]
    PendingTracker["pendingCommandTracker"]
    ConnectionRequests["standConnectionRequests"]
    ProviderReload["providerReload"]
  end
  subgraph protocol["Protocol and neutral contracts"]
    ProviderContract["dashboardProvider"]
    OperatorContract["operatorEvents"]
    TopicNames["nileTopics / gdtStandTopics"]
    CommandDecode["commandMessages / nileMessages"]
    ConnectionDecode["connectionReports"]
    StandValues["gdtStandValues"]
  end

  Main --> App
  App -->|create/dispose| ProviderFactory
  App -->|dashboardOpen ? dashboard : connection page| DashboardPage
  App --> ConnectionPage
  ConnectionPage --> Entry
  ProviderFactory --> Provider
  ProviderFactory --> GdtController
  ProviderFactory --> DemoTopics
  ProviderFactory --> DemoSimulator
  ProviderFactory --> EventLog
  Provider -->|implements| ProviderContract
  Provider -->|supplies table/controller/origin| DashboardPage
  GdtController --> TopicController
  TopicController -->|implements| Controller
  TopicController --> TopicContracts
  TopicController --> EventContracts
  EventLog --> EventContracts
  DemoSimulator --> SimulatorContract
  DemoSimulator -->|observes/publishes| TopicAccess

  App --> DashboardPage
  DashboardPage --> Canvas
  DashboardPage --> Menu
  DashboardPage --> Status
  DashboardPage --> Fullscreen
  DashboardPage --> LayoutActions
  Menu -->|callbacks| DashboardPage
  Menu --> Brand
  LayoutActions -->|snapshot/apply| Canvas
  LayoutActions --> LayoutConfig
  Canvas --> LayoutHook
  Canvas --> LayoutModel
  Canvas --> Floating
  Floating --> Window
  Window --> WindowContext
  Window --> WindowSource
  Floating --> Content
  Content --> DemoPanel
  Content --> ControlsPanel
  Content --> EventsPanel
  Content --> PidPanel
  Content --> TelemetryPanel
  Content --> GraphPanel
  Content --> Placeholder
  DemoPanel --> Frame
  ControlsPanel --> Frame
  EventsPanel --> Frame
  PidPanel --> Frame
  TelemetryPanel --> Frame
  GraphPanel --> Frame
  Placeholder --> Frame
  ControlsPanel --> Controller
  DemoPanel --> Controller
  EventsPanel --> EventContracts
  PidPanel --> PidSource
  TelemetryPanel --> BindingEditor
  TelemetryPanel --> TelemetryHook
  TelemetryPanel --> ConsoleButton
  TelemetryPanel --> SettingsPanel
  TelemetryPanel -->|numeric topic drag| Canvas
  Canvas -->|dragged binding| GraphPanel
  GraphPanel --> GraphHook
  GraphPanel --> GraphPlot
  GraphPanel --> GraphEditor
  GraphPanel --> GraphSettingsPanel
  GraphEditor --> ConsoleButton
  GraphEditor --> SettingsSection
  GraphSettingsPanel --> ConsoleButton
  GraphSettingsPanel --> SettingsSection
  GraphSettingsPanel --> SettingsPanel
  TelemetryPanel -->|get/apply settings| Canvas
  GraphPanel -->|get/apply settings| Canvas

  LayoutHook --> LayoutModel
  LayoutHook --> ActiveStorage
  TelemetryPanel -->|per-instance validated JSON| ModuleStorage["localStorage"]
  GraphPanel -->|per-instance validated JSON| ModuleStorage
  Provider -->|selected table| TopicSubscription
  BindingEditor --> BindingType
  BindingEditor --> TopicSubscription
  TelemetryHook --> BindingType
  GraphHook --> BindingType
  TopicSubscription -->|alias resolution and Topic events| GDT
  TopicAccess --> GDT["GlobalDataTable / Topic"]
  PidSource -->|get_topic + EventTopicUpdate| GDT
  StatusSource -->|direct Live Topic events| GDT
  PendingSource -->|direct Live Topic events| GDT
  TopicController -->|TopicReader/TopicWriter| GDT
  DemoTopics --> GDT
  CommLog --> EventLog
  CommLog --> StatusSource
  Status --> StatusSource
  Status --> PendingSource
  Status --> Controller
  PendingSource --> PendingTracker
  PendingTracker --> CommandDecode
  StatusSource --> ConnectionDecode
  StatusSource --> CommandDecode
  ConnectionRequests --> TopicAccess
  ConnectionRequests --> TopicNames
  DemoTopics --> TopicNames
  DemoSimulator --> TopicNames
  TopicController --> TopicNames
  TopicController --> StandValues
  TopicController --> CommandDecode
  ProviderFactory --> ProviderReload
```

## Relationship semantics

| Relationship | Owner | Receives / depends on | Propagates / produces |
| --- | --- | --- | --- |
| Provider lifecycle | `App` and `createStandProvider` | Saved provider selection and transport configuration. | Live or Demo provider; cleanup of controller, simulator, and owned resources. |
| Page composition | `DashboardPage` | Provider and page-level menu/status/layout state. | Child props and callbacks for canvas, menu, status bar, layout, fullscreen. |
| Module membership | `DashboardCanvas` and `useDashboardLayout` | Catalog, geometry, viewport, user add/remove/reset. | Managed instances, positions, affected-neighbor flags, refs, settings keys. |
| Geometry | `dashboardLayout` | Module kind/ID, surface size, candidate geometry. | Defaults, constraints, snap/collision calculations and validated snapshots. |
| Shared panel shell | `FloatingModule`, `ModuleWindow`, `ModuleFrame` | Geometry/callbacks, module content and provider origin. | Movable/resizable wrapper, detached window lifecycle, shared visual chrome. |
| Shared settings UI | `ConsoleButton`, `SettingsSection`, `SettingsPanel` | Button state/props, section legend/content, panel labels/title/layout options. | Consistent compact controls and settings shells; feature modules retain state, portals, and domain behavior. |
| Operator controls | `UIController` / `TopicUIController` | `TopicReader`, `TopicWriter`, event writer, typed commands. | Requests, report subscriptions, command activity/history; not proof of physical action. |
| Demo simulator | `GdtDemoStand` | Demo-local command topics and simulation policy. | Local responses and later reports; no forwarding to hardware. |
| Topic binding | `GdtTopicBinding` / `topicSubscription` | Alias, optional unit, selected provider table. | Resolved Topic handle and direct `EventTopicUpdate` listener with cleanup. |
| Telemetry | `TelemetryModule` / `useGdtTelemetryRows` | Per-instance topic settings and topic updates. | Scalar value/status/receipt-time rows; numeric topic drag payload. |
| Graph | `TimeSeriesGraphModule` / `useGdtGraphLines` | Numeric topic updates, graph settings, optional dragged binding. | Bounded sample histories and statuses for plot/editor. |
| P&ID | `PIDModule` / `diagramDataSource` | Selected table, diagram aliases, viewer callbacks. | Decoded values and unavailable/invalid states; freshness is unconfirmed. |
| Status | `StatusBar` and data sources | Live status/log observations, provider pending requests, controller activity. | Connectivity, pending-command, and log summaries. Hiding the bar does not stop subscriptions. |
| Persistence | Layout and feature settings helpers | Validated browser snapshots/settings. | Local active geometry, named layouts, telemetry/graph preferences; no backend account sync. |

## Direct GDT topic behavior

- `GdtTopicBinding` is a whole-topic binding, not a schema or field path.
  Persisted JSON keeps alias/unit; runtime handles resolve against the selected
  provider table.
- Consumers resolve only topics present when their subscription starts. There
  is no binding hub, batching registry, catalog, or late-topic discovery.
- Telemetry displays scalar numeric/integer, message, and enum values. Graph
  lines plot numeric scalar values only. Group, Record, and ADT values are not
  flattened into selectable fields.
- `statusSource` and the exported status-bar `pendingCommandSource` observe
  Live GDT. The pending-source factory accepts a table for other consumers.
  P&ID, telemetry, and graph use the selected provider table; the Demo panel
  owns its local simulator queue.
- Publisher timestamps identify topic updates. Browser receipt time is used
  only for telemetry AGE; neither is a sensor-health guarantee.

## Source references

- [Webconsole package README](../frontend/packages/webconsole/README.md)
- [Pages overview](../frontend/packages/webconsole/src/pages/README.md)
- [Shared components](../frontend/packages/webconsole/src/components/README.md)
- [Module overview](../frontend/packages/webconsole/src/modules/README.md)
- [Layout ownership and persistence](../frontend/packages/webconsole/src/layout/README.md)
- [Data layer overview](../frontend/packages/webconsole/src/data/README.md)
- [Controller overview](../frontend/packages/webconsole/src/controller/README.md)
- [Data source guide](./DATA_SOURCES.md)
- [Repository architecture](./ARCHITECTURE.md)
