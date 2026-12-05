# Desktop 0.77.0 격리 설치 후보

2026-12-04. 공개 GitHub Release에는 게시하지 않았다. 원본 IntelliJ IDEA·DataGrip과 이 설치본의 같은 입력 비교는 아직 없다.

| 항목 | 확인한 결과 |
| --- | --- |
| VSIX | `D:\Workspace\Rocketbrain-source-070\rocketbrain-0.228.0.vsix`; SHA-256 `f7f296333b2cd4268a54cd9fdaff9b9427b16f895efe7f8721f6d094b1a1bac1`; 선언된 41개 파일의 내용과 ZIP CRC 일치 |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0770-source-candidate-20261204\RocketbrainDesktop-0.77.0-win32-x64-setup.exe`; 218,699,559바이트; SHA-256 `c304c997434c0be98c0abc7171126236f39aa1eeb52c1af5ca11293df2dacd53` |
| 격리 설치 | `D:\Rocketbrain-CodeOSS\qa-install-0770-candidate`; `.rocketbrain-isolated` 표식, `Rocketbrain.exe`, Desktop 0.77.0·내장 확장 0.228.0 확인. 시작 메뉴 및 HKCU 제거 등록은 기존 0.59.0을 유지 |
| Workbench | 설치본 SHA-256 `fe1635fe72e800e48d26eef6109b3c61d525fb7038b510a676a97d6ee52394ca`; 패키지 영수증과 일치 |
| 내장 확장 | Manifest SHA-256 `d3d30c26c76b3e6ed91fc60cbf3166e61eb7894a55d2539049d6facb25119ffe`; bundle SHA-256 `02dc53c772e483fb9636e91af7d677e64647f6c87c115587a6569eccc2c5acfc`; 영수증 및 소스 빌드와 일치 |

소스 시험은 Workbench **222/222**, Git 복제·인증 **53/53**, DataGrip 템플릿 **32/32**, SQL 표현식 단위·UI **14/14**와 소유 MySQL·MariaDB 각각 **1/1**, Java 시작·정의 **23/23**을 통과했다. 요구사항 원장과 P0 소스 감사도 일치한다. 소유 서버의 SQL 표현식 시험은 기능의 제한된 범위만 검증한다.

Windows 잠금 해제 알림 전이라 Craft Anything CLI로 원본 내부 버튼에 입력하거나 이 설치본의 Ctrl+클릭·계정 추가·템플릿·그리드를 실제로 누르지 않았다. 같은 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**이다. 등록된 시작 메뉴가 0.59.0을 가리키는 사실과 사용자 환경의 Ctrl+클릭 실패 사이의 인과 관계도 아직 확인하지 않았다.
