# Desktop 0.65.0 설치 후보

2026-12-04. Desktop 0.65.0·내장 확장 0.216.0은 Java 정의 공급자의 초기 등록과 DataGrip 빈 `default` 프로젝트의 Clone→Files Attach→Git Add 연결을 포함한다. GitHub Release에는 게시하지 않았다.

- VSIX: `D:\Workspace\Rocketbrain-desktop-065-integration\rocketbrain-0.216.0.vsix`, SHA-256 `554d6c92d9abec74a75a4cd92bfac462c8d1e54ab5878bf2a6c12e70e7fc43be`. 선언된 41개 파일의 내용과 ZIP CRC가 일치한다.
- 설치 파일: `D:\Rocketbrain-CodeOSS\artifacts\desktop-0650-source-candidate-r2-20261204\RocketbrainDesktop-0.65.0-win32-x64-setup.exe`, 218,632,304바이트, SHA-256 `2a8f19d844cb27ef2434b39bb62ce86476023831dd6f66c51cf405db1366ed5e`.
- 격리 QA 설치: `D:\Rocketbrain-CodeOSS\qa-install-0650-candidate-r2`. 격리 표식·실행 파일·제품 버전이 있다. 설치된 Workbench `d54c780e2a726ee571f2c9ac2827ec4af1232fb0b05b34c4ede3ac4aa1e0e34e`, 확장 manifest `88ae3f870de23a3e447f852a801bccc40ad817345a3bd9a5952d2ed98005776c`, 확장 번들 `92cc78c4be06659193ba75d6755440be29bb85a1c4baa5b6a0a1d601da05a866`은 패키지 영수증·현재 소스 빌드와 일치한다.

격리 설치 전후 시작 메뉴 바로가기 SHA-256은 `0672d73407c362d49278d9a5238c822005a2cbe85dd3c5caa87c55c7e793c4d9`로 같고, 기존 HKCU 제거 등록은 0.59.0·`D:\Rocketbrain-CodeOSS\qa-install-0590-candidate\`를 유지한다. 설치본 화면은 실행하지 않았다.

Java 정의 등록·DataGrip 프로젝트·기본 프로젝트·Workbench 집중 시험 222/222, 확장 빌드, 요구사항 원장과 P0 화면 소스 감사가 통과했다. 공개 파일 검사 4,049건에서 위반이 없었다. 확장 번들이 종전 18MiB 상한을 1,029바이트 넘어서 VSIX 패키지·설치 검증기의 동일한 상한을 19MiB로 조정했으며 파일 목록·내용·CRC 검사는 유지했다. 첫 설치 후보는 0.64의 Windows 키맵 시험 수정 전 코드였으므로 이 수정 후보로 교체했다. GitHub CI 결과는 별도로 기록한다.

[Java 등록 범위](java-definition-registration-065-source.md) · [DataGrip Clone 범위](datagrip-default-clone-mapping-065-source.md). 원본 IntelliJ IDEA·DataGrip과 Rocketbrain 설치본의 동일 화면·입력 수락은 **0/315**, 공급자 연결 수락은 **0/357**이다. 사용자 프로필에서 모든 Java Ctrl+클릭이 실패하는 원인과 Enterprise 가져오기 오류는 설치본에서 아직 재현하지 못했다.
