# 0.123.0 설치본 Windows 키맵 정적 대조

2026-12-06. [선정된 400행 원장](windows-keymap-audit.json)과 소스의 [행별 키 경로](keymap-source-snapshot-086.json)를 격리 설치한 Rocketbrain Desktop 0.123.0 / 확장 0.274.0에 대조했다. 400행은 IntelliJ IDEA 206행, DataGrip 194행의 공식 Windows 요약표에서 선택한 집합이며 두 제품의 **전체 기본 키맵 수가 아니다**.

| 설치본 정적 판정 | 행 | 확인 범위 |
| --- | ---: | --- |
| Workbench 삽입 키맵이 고정 소스와 정확히 일치 | 326 | 키·명령·조건·인자를 포함한 86,043바이트 코드가 설치본에 한 번 들어 있다. |
| 내장 확장 manifest에 선택 키 등록 존재 | 4 | IntelliJ·DataGrip의 Alt+Enter와 Shift+F6. |
| 편집기 마우스 제스처 삽입 흔적 존재 | 8 | 클릭·드래그 결과는 확인하지 않았다. |
| 고정 Code OSS에서 네이티브 기본 등록 확인 | 40 | 조건·확장·사용자 키 설정을 포함한 최종 우선순위는 확인하지 않았다. |
| 원장 명령과 네이티브 등록 명령이 다름 | 4 | I043/I061의 Ctrl+Left 계열, D041/D059의 Ctrl+Right 계열. 동작 차이는 실제 입력으로 대조해야 한다. |
| 네이티브 키 등록 미확정 | 18 | 복사·붙여넣기·Undo·기본 완성·검색 이동 등의 키. 보존 규칙은 있으나 최종 기본 키 등록을 확인하지 않았다. |

내장 확장의 source manifest 키 등록 86개 중 설치본에는 25개가 남아 있다. 빠진 61개 중 52개는 이전 `rocketbrain.keyboardProfile.enabled` 전용 조합이고, 선택한 400행에서 확장 경로를 요구하는 네 개는 모두 설치본에 있다. 다른 9개는 기존 VS Code/Rocketbrain 보조 조합이다. 설치본 Workbench와 확장 manifest의 SHA-256은 [0.123.0 포장 영수증](desktop-01230-package-candidate-20261206.md)과 일치한다.

같은 제품에서 한 키가 다른 작업에 연결된 조합은 **16그룹**이다. 각 그룹의 포커스·모드 조건과 입력 우선순위는 설치본에서 재생하지 않아 충돌 결함으로 판정하지 않았다.

이 기록은 **설치본에서 키를 누른 결과가 아니다**. 선정 400행의 실제 설치본 입력·결과 검증은 **0/400**, 원본 IDEA/DataGrip과 같은 조건에서 비교한 결과도 **0/400**이다. 네이티브 미확정 18행과 명령 차이 4행을 연결 완료로 승격하지 않았다. 화면별 포커스, 팝업, 취소, 실제 결과와 재시작은 Windows 잠금 해제 알림 뒤 원본·Rocketbrain을 같은 입력으로 대조한다.

행별 판정은 [JSON 원장](keymap-installed-01230-source-audit.json)에 있다. 재현은 `node scripts/audit-installed-keymap-124.mjs --install <격리 Rocketbrain 설치 폴더> --check`로 한다. 스크립트는 앱을 실행하거나 키를 보내지 않는다.
