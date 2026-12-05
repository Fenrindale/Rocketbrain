# DataGrip 공식 본문 대조 128

공식 DataGrip 2026.3 문서의 잔여 독립 흐름 25개를 전체 workflow-group 원장과 다시 대조했다. **25개 모두 정확한 URL과 ID가 이미 정식 원장에 있었다.** 신규 계약 0개, 신규 공식 URL 0개다. 본문 해시와 크기는 [JSON](datagrip-official-body-reconciliation-128.json)에 있다.

아래 8개는 새 기능 수가 아니라 기존 계약의 수락 조건을 더 구체적으로 관찰하기 위한 후보이다. 원본과 Rocketbrain 설치본의 동일 입력 관찰은 0건이다.

| 기존 계약 | 공식 문서 | 추가 관찰 분기 |
| --- | --- | --- |
| DG-NEW-CLI-DATA-SOURCE | [cli-commands-manage.html](https://www.jetbrains.com/help/datagrip/2026.3/cli-commands-manage.html) | Check action ordering, partial failures, zero/multiple-match errors, schema commands, and persistent results of each supported driver-artifact action. |
| DG-NEW-CLI-INSPECTION | [command-line-code-inspector.html](https://www.jetbrains.com/help/datagrip/2026.3/command-line-code-inspector.html) | Check existing-instance failure, trust boundary, report formats, and the separate offline Problems import popup. |
| DG-NEW-CLI-FILE-TOOLS | [command-line-formatter.html](https://www.jetbrains.com/help/datagrip/2026.3/command-line-formatter.html), [command-line-merge-tool.html](https://www.jetbrains.com/help/datagrip/2026.3/command-line-merge-tool.html) | Check formatter exit/file state for dry-run and running-instance cases, settings precedence, and two-way merge base selection. |
| DG-NEW-PLUGIN-MANAGEMENT | [custom-plugin-repositories.html](https://www.jetbrains.com/help/datagrip/2026.3/custom-plugin-repositories.html), [install-plugins-from-the-command-line.html](https://www.jetbrains.com/help/datagrip/2026.3/install-plugins-from-the-command-line.html) | Check URL validation and first-launch settings-import result after CLI plugin installation; keep install and activation/restart distinct. |
| DG-CAND-HELP-DIAGNOSTICS | [performance-issues-high-cpu-usage.html](https://www.jetbrains.com/help/datagrip/2026.3/performance-issues-high-cpu-usage.html), [performance-issues-high-memory-consumption.html](https://www.jetbrains.com/help/datagrip/2026.3/performance-issues-high-memory-consumption.html), [performance-issues-slow-project-analysis.html](https://www.jetbrains.com/help/datagrip/2026.3/performance-issues-slow-project-analysis.html), [performance-issues-slow-startup.html](https://www.jetbrains.com/help/datagrip/2026.3/performance-issues-slow-startup.html) | Observe each menu position, plugin dependency, prompt, restart, snapshot notification/path and output artifact separately. |
| DG-NEW-GENERAL-CLI | [opening-files-from-command-line.html](https://www.jetbrains.com/help/datagrip/2026.3/opening-files-from-command-line.html), [working-with-the-ide-features-from-command-line.html](https://www.jetbrains.com/help/datagrip/2026.3/working-with-the-ide-features-from-command-line.html) | Check wait completion, temporary startup modes and file/known-project/new-directory routing with resulting filesystem state. |
| DG-CAND-XSLT-RUN | [run-debug-configuration-xslt.html](https://www.jetbrains.com/help/datagrip/2026.3/run-debug-configuration-xslt.html), [xslt-run-configurations.html](https://www.jetbrains.com/help/datagrip/2026.3/xslt-run-configurations.html) | Check overwrite and unset-parameter outcomes, default extra-tab location, and failure for missing input files. |
| DG-CAND-YAML-EDITOR | [yaml.html](https://www.jetbrains.com/help/datagrip/2026.3/yaml.html) | Check exact caret-context transitions and Smart Keys toggle, including dotted-key paste, instead of treating all YAML typing as one pass. |

## 재대조 결과

| 결과 | 수 |
| --- | ---: |
| 정식 원장 ID·정확 URL 일치 | 25/25 |
| 기존 본문 해시와 일치 | 25/25 |
| 신규 요구사항 계약/URL | 0/0 |
| 원본·설치본 동일 입력 수락 | 0 |

문서 본문 재검토는 소스 구현이나 설치본 동등성 증거가 아니다. 잠금 해제 완료 안내 후 Craft Anything CLI로 같은 입력의 메뉴·팝업·취소·오류·성공을 제품별로 확인한다.
