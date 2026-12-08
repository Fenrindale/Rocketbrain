# Desktop 0.152.8 source review

The previous isolated 0.152.7 installation opened the public Java sample's
method declaration with Ctrl+B and Ctrl+click on JDK 25. Its GUI result does
not establish that the new 0.152.8 package has passed an installed retest or
that the first navigation request is always fast. The IntelliJ/Rocketbrain
screen pair remains unaccepted.

This candidate narrows project data source migration to provider-supported
metadata fields. New projects get separate PostgreSQL SecretStorage scopes;
legacy saved-password markers and policy mappings are not copied. Existing
version 1 project records are upgraded once to version 2 with separate scopes.
The upgrade rechecks the record under a shared lock so simultaneous windows
converge. Existing secrets stay in SecretStorage for older installations, but
the upgraded project asks for the password again. A malformed old provider
entry stops opening that record and leaves its file intact for recovery; there
is no repair dialog yet. The candidate also makes opt-in Java definition
timing compatible with isolated test environments where `process` is absent.

The version is desktop 0.152.8 and extension 0.302.7. This is source work on
draft PR #60, not a public release. The 41-file VSIX passed payload and ZIP
checks (SHA-256 `3a8d0d4cc04a203d82cd8bbd9c5f651c19b36b23d9d475910242e4dd270fe042`).
The Windows installer has SHA-256
`c5b43d86332701fdf8b24541a95045e3cff82df8a0cf33caab8f4036e2e7e09f`.
Its separate QA installation completed with exit 0, an isolated-install marker,
extension 0.302.7, and the pinned Workbench hash. Focused migration, password,
and navigation checks passed 31/31. The 216-row baseline has no row-status
changes and paired UI acceptance is still zero. A cold profile, large
enterprise project, and this candidate's installed GUI remain to be checked.
