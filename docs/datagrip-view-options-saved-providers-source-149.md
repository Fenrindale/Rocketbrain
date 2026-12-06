# Saved SQLite and DuckDB View Options — source candidate

This change extends the existing Database Explorer toolbar View Options path to selected, connected saved SQLite and DuckDB data sources. It reads the current source catalog and offers **Filter → Tables/Views** only when those object kinds are present. The menu stages a check change and applies it when the Explorer is clicked, using the same interaction as the existing MySQL/MariaDB filter. Escape or an outside click cancels the draft.

| Source | Observed tree result | Boundary |
| --- | --- | --- |
| Saved SQLite snapshot | Hides matching table or view rows under the selected profile and keeps New Query Console. | Read-only snapshot, current file and snapshot identity required. |
| Saved DuckDB session | Hides matching Tables or Views kind folders under each schema and keeps schemas and New Query Console. | Read-only saved session, current profile revision and session token required. |

The hidden kinds are saved separately for each profile. A disconnected source, a changed selection or profile revision, a replaced snapshot/session, and a catalog without observed tables or views cannot apply a stale menu choice. SQLite also checks the open-session generation, so closing and reopening the same file rejects the old menu even if its SHA is unchanged. A stored hidden kind absent from the current catalog is omitted from the menu draft and removed when another filter is applied. Disposal closes the saved-provider option state; a catalog fetch pending at disposal cannot write a filter, and a write still completing is restored to its prior value. Other View Options categories remain unavailable for these two sources. MySQL/MariaDB behavior is unchanged. This does not expand the underlying database connection, SQL or result-editing capability of either provider.

Source tests use the actual SQLite and DuckDB profile tree providers with catalog records containing a table and view. They check both tree shapes, Filter apply and clear, reconnect persistence, same-file/same-SHA stale offer rejection, obsolete hidden kinds, empty catalog disablement, disposal during catalog fetch or state write, and the Workbench menu's restricted category list. **Original DataGrip and installed Rocketbrain paired input acceptance remains 0.** The currently locked Windows session prevents that comparison.
