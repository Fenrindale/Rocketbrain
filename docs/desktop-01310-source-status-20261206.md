# Desktop 0.131.0 소스 상태

2026-12-06. 내장 확장 0.282.0. 이번 변경은 공식 화면 컨트롤 원장의 미연결 범위를 분리하고, 고급 검색 설정과 Windows 키 우선순위 충돌을 수정했다. 원본 IntelliJ IDEA/DataGrip과 Rocketbrain 설치본을 같은 입력으로 비교한 수락 결과는 아직 없다.

- IntelliJ의 공식 문서 후보 103그룹과 설정 컨트롤 226행을 [후속 원장](idea-p1-traceability-gaps-131.json)에 연결했다. 후보 중 6개는 제한된 소스 경로, 15개는 전용 경로 표식 미발견, 82개는 소스 경로 미판정이다. 컨트롤 226행의 개별 수락 계약은 0개다.
- DataGrip UI Reference의 미연결 53페이지·593행을 [행별 원장](datagrip-orphan-control-ledger-131.json)에 기록했다. 텍스트 이름이 없는 20행, 버튼이 아닌 매크로 참조 57행을 분리했다. 행별 제한된 소스 경로는 고급 설정 2행이며 개별 수락 계약은 0개다.
- [Advanced Settings > Find / Replace](find-preview-advanced-setting-source-131.md)의 미리보기 최대 개수를 설정·적용·취소할 수 있다. Find/Replace in Files와 Show Usages는 같은 상한을 사용한다. 결과 과다 경고 기준은 별도 옵션으로 남는다.
- 고정 Code OSS 1.143.1의 기본 키 등록을 대조해 [선정 키 400행](keymap-source-snapshot-086.json)의 원래 미확인 18행을 소스에서 분류했다. Ctrl+C/X와 IntelliJ Ctrl+Space의 제품별 우선순위 충돌을 수정했다. 설치본 키 입력 수락은 0/400이다.
- [Java Ctrl+클릭 정적 경로](java-ctrl-click-01300-source-route-audit.md)는 격리 후보의 편집기 패치부터 JDT 요청·대상 열기까지 이어진다. 사용자가 보고한 무반응은 실제 클릭 창과 단계가 아직 관찰되지 않아 원인을 단정하지 않았다.

병합 소스의 Workbench·키보드·클립보드·Show Usages 시험 **388/388**, UI 연결 시험 **3/3**, 원장 재생성 검사, 확장 빌드가 통과했다. VSIX 41개 파일의 내용·CRC와 격리 설치본의 해시를 [포장 기록](desktop-01310-package-candidate-20261206.md)에 남겼다. 이는 소스·패키지 검증이며 원본 UI와 설치본 사용 결과의 동등성 검증은 아니다.

기존 216행 상태 **구현 182·부분 16·미구현 6·호스트 제공 12**는 이번 변경으로 수정하지 않았다. P0 화면 동일 입력 수락 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 다음은 정확한 실행 파일·PID·창을 확인한 뒤 Craft Anything CLI로 Java Ctrl+클릭, Enterprise Clone→Import, DataGrip 설정·검색·탐색기·결과 그리드를 원본과 설치본에서 각각 관찰하는 일이다.
