# Windows 0.26.0 확인 범위

배포 파일은 `RocketbrainDesktop-0.26.0-win32-x64-setup.exe`다. 설치 파일 SHA-256은 `f4656fa758ff399f6cd09d7c503a0c55a94c6dd1df906974674a2fe3586bd176`이다. 최종 배포 파일을 격리 위치와 사용자 설치 위치에 각각 설치했고, 두 설치본의 작업 화면 코드 SHA-256은 `4421abcc401e53c10fe8f9c098882f3f79d39b2b8c51714abc3eb9c4f3c325de`였다. README를 현재 버전으로 갱신한 최종 배포 파일에서도 검증한 설치본과 실행 코드 해시가 일치했다.

| 검사 | 설치본에서 확인한 결과 | 재현 검사 |
| --- | --- | --- |
| Java·DB 도구창 | Project의 우클릭 이동·숨김, View 메뉴, 기본 배치, 모드 전환·프로세스 재시작 뒤 우측 배치 보존을 포함한 35단계 통과 | `test/desktop-native-tools.cjs` |
| Java 첫 프로젝트 | 기존 JDK 감지, JDT LS·디버거 설치, Java 엔진 자동 시작, 재시작 뒤 Java 모드 자동 시작과 설정 화면 재진입 | `test/desktop-java-setup.cjs` |
| MariaDB 11.4.8 | SQL 콘솔 두 개의 Ctrl+Enter 결과, Database Output의 전체·개별 선택, 편집 그리드의 2 MiB CSV 선택과 취소 뒤 DB 원본값 보존 | `test/desktop-native-output-import-026.cjs` |
| MySQL 8.4.13 | 위와 같은 경로를 별도 실제 서버에서 통과 | `test/desktop-native-output-import-026.cjs` |

오프라인 소스 검사 537개 파일에서 2,760개 항목을 실행했다. 2,456개 통과, 304개는 필요한 외부 런타임이 없어 건너뛰었고 실패는 없었다. 이번 변경과 직접 관련된 집중 검사 91개도 모두 통과했다.

Java 설치 검사에서는 첫 실행과 재시작 검사를 별도로 완료했다. 첫 실행의 엔진 준비와 자동 시작은 실제 설치본에서 확인했으며, 재시작 검사는 수정된 화면 위치 검사로 다시 실행했다. 설치 취소와 재시도, 헤더 Options·드래그 도킹은 소스 테스트 범위다. 큰 파일은 가져오기 설정 화면까지 열고 취소했다. 이 그리드 진입점의 적재·커밋은 이번 설치본 검사에 포함되지 않았다.

[기능 216개·키맵 400개 재점검](functional-parity-audit-20261201.md)은 이전 버전 근거와 이번 설치본 근거를 구분한다. 이 확인 범위는 IntelliJ IDEA·DataGrip의 전체 기능 또는 화면 동등성을 뜻하지 않는다.
