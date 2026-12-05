# IntelliJ 공식 본문 검토 0.131

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 1265개와 겹치지 않는 **10개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-131.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **1275/1275**, 아직 검토 기록이 없는 주제는 **0개**다. 기존 요구사항 밖의 후보는 **5개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Subversion](https://www.jetbrains.com/help/idea/2026.3/using-subversion-integration.html) | IDEA-071; IDEA-CAND-131-001 | Inspect actual SVN workflow before linking it to Rocketbrain implementation. |
| [Flow](https://www.jetbrains.com/help/idea/2026.3/using-the-flow-type-checker.html) | IDEA-038, IDEA-114; IDEA-CAND-131-002 | Compare settings controls, config tooltip, Problems panes and fix result. |
| [Webpack](https://www.jetbrains.com/help/idea/2026.3/using-webpack.html) | IDEA-071, IDEA-106 | Compare auto/manual picker, file names, alias Ctrl+click, completion and docs. |
| [V8 CPU and Memory Profiling](https://www.jetbrains.com/help/idea/2026.3/v8-cpu-and-memory-profiling.html) | IDEA-087, IDEA-106; IDEA-CAND-131-003 | Compare configuration toggles, collection controls, tree/flame/snapshot tabs and export. |
| [Vaadin](https://www.jetbrains.com/help/idea/2026.3/vaadin.html) | IDEA-114 | Inspect linked workflow before claiming installed parity. |
| [Vagrant](https://www.jetbrains.com/help/idea/2026.3/vagrant-support.html) | IDEA-114 | Inspect linked workflow before claiming installed parity. |
| [Cloud Foundry](https://www.jetbrains.com/help/idea/2026.3/working-with-clouds.html) | IDEA-114 | Inspect linked workflow before claiming installed parity. |
| [Workspace](https://www.jetbrains.com/help/idea/2026.3/workspaces.html) | IDEA-001, IDEA-071, IDEA-090, IDEA-114; IDEA-CAND-131-004 | Compare new workspace wizard, project-add dialog, clone subset, tree context actions and build window state. |
| [YAML](https://www.jetbrains.com/help/idea/2026.3/yaml.html) | IDEA-010, IDEA-015, IDEA-016, IDEA-024, IDEA-037, IDEA-038; IDEA-CAND-131-005 | Compare schema popup/mapping page, intentions, Ctrl+click anchor, Structure View Options and Copy Reference. |
| [Yeoman](https://www.jetbrains.com/help/idea/2026.3/yeoman.html) | IDEA-114 | Inspect linked workflow before claiming installed parity. |

## 신규 요구사항 후보

- IDEA-CAND-131-001: Subversion version-control integration ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/using-subversion-integration.html))
- IDEA-CAND-131-002: Flow language-server type checking and context assistance ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/using-the-flow-type-checker.html))
- IDEA-CAND-131-003: V8 CPU and heap profiler interactive analysis ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/v8-cpu-and-memory-profiling.html))
- IDEA-CAND-131-004: Multi-project workspace create, clone, load and unlink flow ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/workspaces.html))
- IDEA-CAND-131-005: YAML schema switcher, property fill and anchor navigation ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/yaml.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 10개 모두 **0**이다.

Workspace·YAML·Flow·V8·Webpack과 잔여 공식 색인 10개의 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-131.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
