# Desktop 0.59.0 설치 후보

2026-12-04. `codex/desktop-059-integration`의 통합 소스로 Desktop `0.59.0`과 내장 확장 `0.210.0`을 만들었다. 기반 Code OSS 커밋은 `e646868227c3e3a9e3f24277c8c7220be42c0be7`이다. 개발 채널의 서명되지 않은 설치 후보이며 GitHub Release에는 게시하지 않았다.

- VSIX: `D:\Workspace\Rocketbrain-desktop-059-integration\rocketbrain-0.210.0.vsix`, SHA-256 `43dff0c932929037ed0dcdd4d9fb31deea590d898aea4f716aedcd02109f961e`. 선언한 41개 파일의 내용과 ZIP CRC를 확인했다.
- Windows 설치 파일: `D:\Rocketbrain-CodeOSS\artifacts\desktop-0590-source-candidate-20261204\RocketbrainDesktop-0.59.0-win32-x64-setup.exe`, 218,611,823바이트, SHA-256 `b5bc273325530223cabaca930a5ee9331f1d2e9b5868f2e061c2a121a967f741`. 패키지 영수증과 업데이트 JSON이 같은 값을 기록한다.
- 별도 경로 설치: `D:\Rocketbrain-CodeOSS\qa-install-0590-candidate`. 조용한 설치 종료 코드 0과 로그의 `Installation process succeeded`를 확인했다. 설치된 Workbench SHA-256 `b95bacd1de9380ae8ee8af9d290075d289ad3c8ec9796f908fff4e74aec76b0b` 및 내장 확장 manifest SHA-256 `45b8b5325478096061289b270a15832a43027a7ed08aae1da834112c50ae52e0`는 패키지 영수증과 일치한다. 확장 번들 SHA-256 `79193be1043fcea63653a8168806c0475a3cc1087ba62775b656299ce7e55946`는 통합 소스 빌드와 일치한다. 설치된 제품 메타데이터는 Desktop `0.59.0`, 확장 `0.210.0`이다. 설치 명령에서 `/RB_ISOLATED=1`이 빠져 시작 메뉴 바로가기와 HKCU 제거 등록이 시험 경로로 바뀌었다. 이전 바로가기 대상은 확인되지 않아 임의 복원하지 않았다.

이 후보는 [완료 후 설정 가져오기](manual-settings-import-059-source.md), [Enterprise Clone의 하위 모듈·계정 인증](idea-enterprise-clone-submodules-059-source.md), [JDT 라이브러리 소스 정의 이동](java-library-definition-059-source.md)을 합친다. 통합 Workbench 합성 화면 시험 164건과 Git Clone 로컬 시험 30건, 전체 오프라인 시험 **3,348건 중 통과 3,035건·건너뜀 313건·실패 0건**, 확장 빌드·요구사항 원장·P0 소스 감사가 통과했다. 실제 JDT LS 1.63의 라이브러리 정의 응답은 분리 소스에서 확인했다. 코드 커밋 `a40fbf84`의 통합 PR CI는 실행된 8개 작업이 모두 통과했다.

원본 IntelliJ/DataGrip과 Rocketbrain 설치본의 같은 화면·입력 결과, 사용자 프로필의 모든 Ctrl+클릭 실패, 실제 GitHub Enterprise 프로젝트 가져오기는 Windows 잠금 해제 알림 뒤에 검증한다. 현재 선택 화면 동일 조건 수락 **0/315**, 공급자 연결 수락 **0/357**이다.
