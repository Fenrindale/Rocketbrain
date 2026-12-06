# Desktop 0.145.0 소스 상태

2026-12-06. 내장 확장 0.295.0. [0.144 범위](desktop-01440-source-status-20261206.md)에 이어 Editor Tabs 코어 선택과 DataGrip LocalDB 설정 진입을 연결했다.

- Editor Tabs의 `When the current tab is closed, activate`에서 왼쪽·오른쪽·최근 탭을 선택하면 Code OSS `EditorGroupModel`이 같은 그룹의 다음 편집기를 실제로 고른다. 기본값 `native`는 기존 동작을 유지한다. [코어 차이와 남은 범위](editor-tabs-core-layout-gap-145.md)에 탭 위치·개수 제한·초과 정책을 구분했다. 원본의 “최근 열린” 순서와 Code OSS의 최근 활성 순서는 설치본에서 대조해야 한다.
- DataGrip 중앙 Add에는 SQL Server LocalDB의 별도 설정 초안이 있다. 인스턴스 목록은 `SqlLocalDB.exe info`만 읽기 전용으로 조회한다. [LocalDB 범위](datagrip-localdb-setup-only-145.md)에 적은 대로 검토된 명명 파이프·인증 브리지가 없어 실제 연결 Test·Apply·저장은 차단한다. 현재 PC에는 LocalDB 유틸리티가 없어 서버 연결 시험은 수행하지 않았다.
- 통합 소스의 집중 시험 **42/42**, Workbench 화면 모델 **362/362**, 창 식별·입력 하네스의 입력 없는 시험 **10/10**, 확장 빌드가 통과했다. [0.145 격리 설치 후보](desktop-01450-package-candidate-20261206.md)의 VSIX 41파일·설치 파일·설치된 Workbench 해시도 확인했다. 전체 공개 오프라인 시험은 최종 소스 푸시 뒤 확인한다. 0.143에서 시험한 소유 MySQL·MariaDB 서버 결과를 이번 변경의 실서버 검증으로 재계산하지 않는다.
- [대형 Enterprise 실원격 헤드리스 시험](enterprise-live-clone-import-headless-145.md) **1/1**이 통과했다. 얕은 복제본의 원격 HEAD와 추적 Java 파일 5,015개, 실제 JDT Gradle 프로젝트 15개·소스 루트 44개·정의 응답 1건을 확인했다. 원본 제품·Rocketbrain 설치본의 동일 화면 입력 결과로 세지 않는다.

[Ctrl+클릭 등록본 조사](java-ctrl-click-registered-versus-isolated-145.md)는 Windows 등록 Rocketbrain이 여전히 Desktop 0.59.0인 점과 0.144 격리본의 제스처 보정 존재를 구분한다. 실패한 창의 실제 입력·유효 설정이 없어 사용자가 신고한 전면 실패의 원인은 미확정이다. [Project New Module 조사](idea-new-module-wizard-gap-145.md)는 현재 빠진 마법사와 빌드/JDT 계약을 기록한다.

원본 IntelliJ·DataGrip과 최신 Rocketbrain 설치본의 동일 입력 수락은 P0 화면 **0/322**, 공급자 연결 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 잠금 해제 완료 통지 뒤 [공개 Java 표본 동일 입력 계획](java-navigation-paired-input-145.md)의 Ctrl+호버·클릭과 Enterprise Clone·Project New Module·Editor Tabs·DataGrip LocalDB 원본 화면을 Craft Anything CLI로 단계별 대조한다.
