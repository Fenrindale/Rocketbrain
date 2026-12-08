# DDL tab title and path contract

The observed DataGrip table definition tab uses `<object> (DDL) [<profile>]` while its navigation path ends with the plain object name. Rocketbrain's virtual SQL document previously used one URI leaf for both, so the tab title and breadcrumb could not both match that observation.

The Code OSS source patch in `desktop/db-ddl-tab-label.cjs` changes `TextResourceEditorInput.getName()` only for `rocketbrain-object-source` URIs whose query begins with `rbDdlProfile=`. It displays `<last path segment> (DDL) [<query suffix>]`. The breadcrumb continues to use the URI path, so its leaf can remain the plain object name. Other schemes and object-source URIs without the marker keep the native label.

For the extension integration, construct a URI with a plain object name as the last path segment and set `query: 'rbDdlProfile=' + profileName`. Pass the raw profile name to `vscode.Uri.from`; its serializer encodes reserved characters and its parser restores the raw query. Do not encode the profile separately or parse the query with `URLSearchParams`, because a literal percent sequence could be decoded twice. Keep the per-document UUID in the URI fragment so same-named objects in separate sessions remain distinct. The existing document identity key uses the complete URI string; Code OSS's resource map also keys by the complete URI string.

The source patch is registered in `scripts/source-patch-manifest.cjs` for the pinned Code OSS build. It is not applied to the prebuilt VSCodium package used for 0.162.0. The 0.163 source-built installer must be checked in the actual SQL Ctrl+click flow before this screen behavior is accepted; source tests alone do not establish the tab and breadcrumb display.
