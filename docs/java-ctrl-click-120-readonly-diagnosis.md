# Java Ctrl+click: registered and isolated build check

2026-12-05. This check read local installation files, registration and sanitized Java status logs. Windows unlock had not been reported, so neither the original IDE nor Rocketbrain received mouse or keyboard input. It cannot attribute the user's failed clicks to a cause.

| Gate | Observation | Limit |
| --- | --- | --- |
| Registered application | The HKCU uninstall entry still points to Rocketbrain Desktop 0.59.0. No `Rocketbrain.exe` process was running during this check. | The executable used for the reported failure is unknown. |
| Native Windows Java link gesture | The registered 0.59 Workbench bundle lacks the Java-specific `Ctrl+click` gesture override and its model-language refresh. The separately installed 0.118 candidate contains both. Its compiled `vt` alias is the macOS platform flag, so the override applies on Windows. | Bundle bytes establish the intended input path; no actual click was delivered. The 0.59 gesture still depends on the effective `editor.multiCursorModifier` setting. |
| Engine configuration | The registered user settings enable Java and do not specify a global `editor.multiCursorModifier` override. The configured JDK executable and JDT LS directory exist. | A present runtime does not establish startup, trust, project import, or a definition response. Workspace settings may override the global gesture. |
| Existing Java status logs | The seven most recent `Rocketbrain Java` log files from 2026-12-02 record only `stopped`, with zero definition phases. One earlier 09:28 session records `stopped → starting → running`, also with zero definition phases. | None is tied to the failed user click or proves that a Java editor was open. The log search intentionally omitted paths, symbols and source. |

Source tracing finds the registered Java definition startup provider, pinned Code OSS link gesture, JDT LS readiness wait and definition middleware wired in the 0.118 candidate. Existing source and synthetic JDT tests exercise these parts, but do not establish the user's installed input route. No source defect is reproducible from the read-only evidence, so this check does not assign or patch an inferred cause.

After the user confirms Windows unlock, observe the same Java method call in the exact registered application and in the isolated candidate. Record the executable/PID, active editor URI and language, trust, mode, effective multi-cursor setting, direct definition-provider result, Ctrl+hover link, Ctrl+click destination, and sanitized definition phases. The first divergent gate determines whether the repair belongs to installation selection, editor input, engine startup/import, definition resolution or navigation UI.
