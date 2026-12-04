# Desktop 0.66.0 설치 후보

2026-12-04. Desktop 0.66.0·내장 확장 0.217.0은 DataGrip Directory Mappings의 Add·Edit·Remove와 미등록 Git 루트 Add roots·Ignore·Unignore를 Settings Apply/OK·Cancel 흐름에 연결한다. GitHub Release에는 게시하지 않았다.

- VSIX: `D:\Workspace\Rocketbrain-desktop-066-integration\rocketbrain-0.217.0.vsix`, SHA-256 `34816765a2e9ccad25efb83492274f8e96edc9c3918c6f3ee37560979382ff39`. 선언된 41개 파일의 내용과 ZIP CRC가 일치한다.
- 설치 파일: `D:\Rocketbrain-CodeOSS\artifacts\desktop-0660-source-candidate-20261204\RocketbrainDesktop-0.66.0-win32-x64-setup.exe`, 218,637,352바이트, SHA-256 `44493293099fdeeea23d9167efa9a0db1773fcede4aed40a45addfa1633e6f4f`.
- 격리 QA 설치: `D:\Rocketbrain-CodeOSS\qa-install-0660-candidate`. 격리 표식·실행 파일·제품 버전 0.66.0과 확장 버전 0.217.0을 확인했다. 설치된 Workbench SHA-256 `915fd99c1310056f8b635359c62f7cfd179078ffb517df3d114b97959dfb33d2`와 확장 manifest SHA-256 `9a70f8fc72a8ca190c4bfad4e652e3ea32526b83e2e0992192a741caf1c285a4`는 패키지 영수증과 일치한다. 확장 번들 SHA-256 `34aec0078e03e011e80c498304934258629f594c592ac0f8f1ea7d9cf5059ef0`은 현재 소스 빌드와 일치한다.

격리 설치 전후 시작 메뉴 바로가기 SHA-256은 `0672d73407c362d49278d9a5238c822005a2cbe85dd3c5caa87c55c7e793c4d9`로 같고, 기존 HKCU 제거 등록은 0.59.0을 유지한다. 설치본 화면은 실행하지 않았다.

전체 오프라인 소스 시험 3,402건은 통과 3,088건·조건부 건너뜀 314건·실패 0건이다. 관련 DataGrip/Workbench 집중 시험 231/231, 확장 빌드, 요구사항 원장 216개·P0 화면 45개 소스 검사가 통과했다. 공개 파일 검사 4,050건에서 위반이 없었다. GitHub 초안 PR #50의 소스 SHA `afd147a2`에서 CI 8/8이 통과했다.

[DataGrip 매핑 소스 범위](datagrip-directory-mappings-066-source.md). 원본 IntelliJ IDEA·DataGrip과 Rocketbrain 설치본의 동일 화면·입력 수락은 **0/315**, 공급자 연결 수락은 **0/357**이다. 사용자 프로필의 전면 Java Ctrl+클릭 실패와 GitHub Enterprise 가져오기 오류는 설치본에서 아직 재현하지 못했다.
