# Desktop 0.83.0 소스 상태

2026-12-04. 내장 확장은 **0.234.0**이다. IntelliJ Clone Repository의 GitHub Enterprise 탭에 인증 방식 선택을 연결했다. `Git Credential Manager`를 고르면 같은 탭에서 Enterprise 서버·HTTPS 저장소 URL·대상을 입력해 기존 Git 자격 증명 도우미로 복제한다. 계정 토큰·GitHub CLI 경로는 유지한다. 인증정보가 포함된 URL은 거부하고, GCM 경로에는 토큰이나 계정 ID를 전달하지 않는다. 일반 원격 URL은 Git의 복제 인자와 저장된 origin에 남는다. [현재 가져오기 결손](enterprise-import-ctrl-click-gap-082.md)에 기록된 복제 뒤 Java 모델 완료 상태는 아직 연속 설치본에서 확인하지 못했다.

Java Ctrl+클릭의 정의 요청 단계에서 모드·신뢰·엔진 준비·provider 부재·인덱싱 시간 초과·정의 없음이 확인되면 기존 Java 상태 항목과 Java Setup의 Problems 영역에 원인과 복구 경로를 표시한다. 다음 요청이나 정의 성공 시 이전 오류 표시를 지운다. 새 Java Setup 버튼이나 별도 제품 화면은 추가하지 않았다. 이 진단은 사용자의 모든 Ctrl+클릭 실패 원인을 확정하거나 정의 이동 자체를 수락했다는 뜻이 아니다.

Enterprise 복제, Workbench와 Java 선언 이동 진단을 합친 소스 시험 **320/320**과 확장 빌드가 통과했다. 이는 원본 제품과 설치본의 실제 버튼·마우스 입력 결과가 아니다.

[0.83 격리 설치 후보](desktop-0830-package-candidate-20261204.md)의 VSIX·설치 파일·내장 확장·Workbench 해시를 확인했다. 기존 시작 메뉴 등록본은 교체하지 않았다.

[기능 과대표시 감사](feature-overclaim-audit-083.md)는 `implemented` 다섯 행의 제한된 직접 경로와 빠진 설치본 대조를 분리한다. [0.83 동일 입력 계획](ui-paired-next-input-plan-083.md)은 IntelliJ·DataGrip 원본과 Rocketbrain 격리 설치본에서 같은 위치·입력·취소·성공·재시작을 비교할 우선 순위 10개를 적었다. Craft Anything CLI 0.6.1은 저장된 클린룸 증거 21건만 재조회했다.

현재 선택 화면 계약은 **46개·322개 관문**, 원본·설치본의 동일 조건 수락은 **0/322**다. DB 공급자 연결 수락도 **0/357**이다. 사용자의 잠금 해제 통지 전이라 원본 제품이나 Rocketbrain 설치본에 이번 변경의 마우스·키 입력을 넣지 않았다. 실제 Enterprise 인증·복제·첫 Java 가져오기와 사용자 프로젝트의 Ctrl+클릭을 완료로 기록하지 않는다.
