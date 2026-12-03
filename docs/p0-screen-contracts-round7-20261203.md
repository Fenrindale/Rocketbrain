# P0 화면 계약 7: 첫 실행·프로젝트 진입·명령 팝업·찾기

2026-12-03. 기존 30개 화면 계약에 일곱 화면을 추가한다. 이 계약은 IntelliJ IDEA·DataGrip 2026.3 공식 문서와 기존 작업 흐름의 수용 문장에서 만든 **앞으로의 입력 검수 항목**이다. 원본 설치본을 새로 조작하거나 Rocketbrain 0.48 설치본을 비교한 기록이 아니다. 181개 흐름 전체의 화면 목록도 아니다. 각 화면에서 원본과 Rocketbrain에 같은 입력을 보내 진입·활성 조건·배치·취소·오류·성공·재시작을 따로 기록한다. 원본 UI나 자산을 복사하지 않는다.

## 1. IntelliJ IDEA 첫 실행 Import Settings와 Home

[IntelliJ IDEA 첫 실행](https://www.jetbrains.com/help/idea/2026.3/run-for-the-first-time.html)은 새 프로필의 Import Settings에서 다른 IDE 설정 선택·부분 가져오기·건너뛰기 후 Home으로 이어지는 흐름을 설명한다. 기존 `BOTH-WF-FIRST-RUN-001`의 IntelliJ 쪽 화면 계약이며 DataGrip 첫 실행과 별도로 판정한다. 현재 원본/설치본 동일 조건 완료 관문은 0/7이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 독립 새 프로필에서 앱을 처음 실행해 Import Settings 첫 화면을 열고, 건너뛴 프로필에서는 수동 가져오기 메뉴 진입을 찾는다. |
| 활성 조건 | 이전 JetBrains IDE·VS Code 설정 유무, 여러 버전, 다른 사용자 프로필, 오프라인 상태를 나눈다. |
| 팝업/배치 | 원본의 이전 IDE 목록·Other Options·Visual Studio Code·Skip Import, 항목 선택·완료 알림, 이어지는 Home의 위치와 초점을 기록한다. |
| 입력·취소 | 출처와 가져올 항목을 바꾸고 Import Settings·Skip Import·뒤로·닫기를 각각 실행해 어느 단계에서 프로필이 작성되는지 확인한다. |
| 오류 | 읽을 수 없는 이전 설정·가져오기 실패·중도 취소에서 메시지와 새 프로필의 부분 변경·재시도 진입점을 확인한다. |
| 성공 | 실제 선택한 키맵·테마·플러그인·최근 프로젝트만 반영되고 Home의 New Project·Open·Clone Repository가 열리는지 확인한다. |
| 재시작 | 가져오기·건너뛰기 각각의 프로필을 재실행해 첫 실행 창 재표시 여부와 설정·최근 프로젝트 보존을 확인한다. |

## 2. DataGrip 첫 실행 Import Settings와 기본 프로젝트

[DataGrip 첫 실행](https://www.jetbrains.com/help/datagrip/2026.3/run-for-the-first-time.html)은 Import Settings 뒤 기본 프로젝트와 Welcome 탭으로 이어진다. 같은 `BOTH-WF-FIRST-RUN-001`의 DataGrip 쪽 화면 계약이며 IntelliJ Home 결과로 대신하지 않는다. 현재 원본/설치본 동일 조건 완료 관문은 0/7이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 독립 새 프로필에서 앱을 처음 실행해 Import Settings를 열고, Skip 뒤 수동 ZIP 설정 가져오기 경로를 연다. |
| 활성 조건 | 이전 DataGrip·다른 JetBrains IDE·VS Code 설정 유무, 복수 이전 버전과 네트워크 없는 시작을 나눈다. |
| 팝업/배치 | 이전 IDE 선택·Other Options·Visual Studio Code·Skip Import, 항목 선택·완료 알림과 기본 프로젝트 Welcome 탭의 화면 소유권·위치를 기록한다. |
| 입력·취소 | 이전 IDE/VS Code 출처·선택 항목을 변경하고 Import Settings, Skip Import, 취소·닫기를 각각 실행한다. |
| 오류 | 이전 설정 파일 손상·읽기 실패·중간 취소에서 오류·부분 설정·다시 가져오기 경로를 확인한다. |
| 성공 | 선택한 설정만 적용되고 기본 프로젝트 Welcome에서 데이터 소스 진입, 테마·키맵·설정 진입이 동작하는지 확인한다. |
| 재시작 | 가져오기·건너뛰기 후 재실행해 첫 실행 화면, 기본 프로젝트, Welcome 탭과 설정의 복원 범위를 확인한다. |

## 3. DataGrip 프로젝트 New·Open·Recent와 Files 첨부

[프로젝트 생성·열기](https://www.jetbrains.com/help/datagrip/2026.3/create-open-and-move-projects.html)와 [Files 도구창](https://www.jetbrains.com/help/datagrip/2026.3/use-files-tool-window.html)은 프로젝트 위젯/File 메뉴의 New·Open·Recent, Attach/New Window/This Window 결정과 오른쪽 Files의 첨부 디렉터리를 설명한다. `DG-WF-PROJECT-001`의 화면이며 데이터 소스 추가 화면으로 대신하지 않는다. 현재 원본/설치본 동일 조건 완료 관문은 0/7이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 프로젝트 위젯·File > New > Project·File > Open·File > Recent Projects, Files 헤더의 Attach Directory를 각각 연다. |
| 활성 조건 | 빈 기본 프로젝트·기존 프로젝트·이미 열린 프로젝트·기존 `.idea` 유무·같은 폴더 중복 첨부를 구분한다. |
| 팝업/배치 | 이름/위치 선택창, Attach·New Window·This Window 선택, Files 오른쪽 트리와 첨부 버튼·창 전환 위치를 기록한다. |
| 입력·취소 | 프로젝트 경로 변경·열기 방식 선택·첨부 디렉터리 선택을 시험하고 각 선택창에서 Cancel/Escape·뒤로를 누른다. |
| 오류 | 없는/읽기 전용 폴더, 이미 열린 경로, 잘못된 첨부 경로에서 메시지와 현재 프로젝트·데이터 소스 보존을 확인한다. |
| 성공 | 선택한 폴더가 프로젝트 또는 Files의 첨부 노드로 열리고 SQL 파일의 편집·데이터 소스 선택 진입이 맞는 창에서 동작하는지 확인한다. |
| 재시작 | 프로젝트·첨부 목록·최근 목록·열린 창·Files 배치와 Open project in 설정을 재실행 뒤 확인한다. |

## 4. DataGrip Clone Repository와 기존 프로젝트 Files 첨부

[Git 저장소 설정](https://www.jetbrains.com/help/datagrip/2026.3/set-up-a-git-repository.html)은 Clone 뒤 새 프로젝트 신뢰/열기와, 기존 프로젝트에 붙일 때 Don't Open → Files Attach Directory → VCS Directory Mapping을 별개로 설명한다. [GitHub 계정 설정](https://www.jetbrains.com/help/datagrip/2026.3/set-up-a-github-account.html)의 Enterprise 서버·토큰 분기도 관찰한다. `DG-WF-VCS-CLONE-001`의 화면이며 IntelliJ Clone 창 검수로 대체하지 않는다. 현재 원본/설치본 동일 조건 완료 관문은 0/7이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | Git/VCS > Clone/Get from Version Control, File > New > Project from Version Control, Settings > Version Control > GitHub, Files Attach를 각각 연다. |
| 활성 조건 | 직접 URL·Enterprise 계정 로그인 전후, Git/GitHub 플러그인, 기존 DataGrip 프로젝트·대상 폴더 충돌을 나눈다. |
| 팝업/배치 | URL/호스팅 목록·대상·Shallow clone, Enterprise Server/Token/Add Account, Trust/Don't Open, Files Attach와 Directory Mappings의 위치·순서를 기록한다. |
| 입력·취소 | 계정·URL·대상·깊이를 바꿔 Clone/Cancel, 복제 후 새 창/기존 창/Don't Open, Attach와 매핑 추가·취소를 각각 시험한다. |
| 오류 | 인증·TLS·Git 실행·대상 충돌·첨부/매핑 실패에서 재시도 위치와 원래 프로젝트·데이터 소스·부분 복제 폴더 상태를 확인한다. |
| 성공 | 새 프로젝트에는 Git 루트와 파일이, 기존 프로젝트에는 Files 첨부 노드와 VCS 매핑이 생기고 SQL 파일·데이터 소스가 같은 프로젝트에서 쓰이는지 확인한다. |
| 재시작 | Enterprise 계정·최근 저장소·첨부 디렉터리·VCS 매핑·신뢰 상태가 다시 열릴 때 어떻게 보존되는지 확인한다. |

## 5. IntelliJ IDEA Run Anything 팝업

[Run Anything](https://www.jetbrains.com/help/idea/2026.3/running-anything.html)은 두 번 Ctrl, 실행 구성·명령·최근 프로젝트 검색, 문맥 선택, Shift 디버그/Alt 현재 파일 작업 디렉터리를 구별한다. `IDEA-OFFICIAL-GAP-101`은 키 등록만으로 충족되지 않는다. 현재 원본/설치본 동일 조건 완료 관문은 0/7이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | Java 프로젝트 편집기·Project·Home에서 Ctrl을 두 번 누르고, 사용자 도구막대에 추가한 Run Anything 버튼에서도 연다. |
| 활성 조건 | 실행 구성·Maven/Gradle 작업·최근 프로젝트·HTTP 요청 유무, 파일/모듈 문맥과 키맵의 double modifier 활성 상태를 나눈다. |
| 팝업/배치 | 입력란·제안 목록·문맥 선택·최근 항목의 위치와 선택 초점, 도구막대 진입 후 같은 팝업인지 기록한다. |
| 입력·취소 | 구성 이름, `?`, Maven/Gradle 명령, 최근 프로젝트를 입력하고 화살표·Space·Enter·Esc, Shift 디버그·Alt 작업 디렉터리 변경을 시험한다. |
| 오류 | 없는 구성/명령, 잘못된 명령 인수, 실행 도구 부재에서 팝업 메시지·터미널 위임·실행 실패 표시를 확인한다. |
| 성공 | 선택 항목이 올바른 Run/Debug 구성·빌드 작업·명령·프로젝트에 연결되고 Run/Debug 창과 실제 종료 코드가 대응하는지 확인한다. |
| 재시작 | 최근 명령·프로젝트·문맥, 도구막대 위치·사용자 키맵 변경이 앱 재실행 뒤 유지되는 범위를 확인한다. |

## 6. IntelliJ IDEA Find·Replace in Files 대화창

[프로젝트 찾기·바꾸기](https://www.jetbrains.com/help/idea/2026.3/finding-and-replacing-text-in-project.html)는 Ctrl+Shift+F/R, 검색 범위·Words/Match case/Regex·File mask·미리보기와 Find 도구창 이동을 설명한다. `BOTH-WF-FIND-REPLACE-001`의 IntelliJ 쪽 팝업이며 DataGrip SQL 파일 검색과 별도로 비교한다. 현재 원본/설치본 동일 조건 완료 관문은 0/7이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | Java 편집기와 Project 트리에서 Edit > Find의 파일·프로젝트 찾기/바꾸기, Ctrl+F/R·Ctrl+Shift+F/R을 각각 연다. |
| 활성 조건 | 선택 텍스트, 여러 모듈, 범위와 파일 마스크, 읽기 전용 파일·검색 결과 0건을 나눈다. |
| 팝업/배치 | 파일 내부 검색 줄, Find/Replace in Files의 입력·필터·범위·미리보기·Open in Find Window와 하단 새 탭 선택 위치를 기록한다. |
| 입력·취소 | 검색어·정규식·범위·마스크를 바꾸고 단일/전체 교체·미리보기·Esc·Undo를 눌러 실제 파일 변경을 대조한다. |
| 오류 | 잘못된 정규식, 읽기 전용/삭제 파일, 변경된 파일에서 오류·부분 교체·취소 후 파일 보존 상태를 확인한다. |
| 성공 | 미리보기/Find 도구창 결과 수·파일·줄이 실제 내용과 같고 선택한 대상만 교체되는지 확인한다. |
| 재시작 | 검색 기록·범위·새 결과 탭·대화창 옵션의 보존 범위를 재열기 뒤 확인한다. |

## 7. DataGrip SQL 파일 Find·Replace in Files 대화창

[DataGrip 파일 찾기·바꾸기](https://www.jetbrains.com/help/datagrip/2026.3/finding-and-replacing-text-in-project.html)는 Ctrl+Shift+F/R의 SQL 파일 범위 검색·미리보기·Find 도구창을 설명한다. `BOTH-WF-FIND-REPLACE-001`의 DataGrip 쪽 팝업이며 결과 그리드 Ctrl+F와 동작을 분리한다. 현재 원본/설치본 동일 조건 완료 관문은 0/7이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | SQL 편집기·Files의 프로젝트/첨부 폴더·결과 그리드 포커스에서 Edit > Find와 Ctrl+F/R·Ctrl+Shift+F/R을 각각 연다. |
| 활성 조건 | 프로젝트 루트·첨부 디렉터리·SQL 파일·스크래치/콘솔, 결과 그리드 포커스와 선택 텍스트를 나눈다. |
| 팝업/배치 | 파일 내부 검색 줄, Find/Replace in Files의 범위·File mask·검색/교체 입력·미리보기·Find 도구창과 그리드 검색 위치를 구분해 기록한다. |
| 입력·취소 | SQL 파일 검색/교체, 첨부 폴더 범위·마스크·정규식·미리보기·Esc·Undo를 시험하고 그리드의 Ctrl+F는 파일 교체와 분리한다. |
| 오류 | 0건·잘못된 정규식·읽기 전용/삭제 파일·변경된 파일에서 메시지와 적용 전후 SQL 파일 보존을 확인한다. |
| 성공 | Find 도구창 결과가 실제 SQL 파일·줄로 열리고 선택한 파일만 수정되며 결과 그리드 검색은 데이터·파일을 바꾸지 않는지 확인한다. |
| 재시작 | 검색 기록·범위·Find 결과 탭·그리드 검색값의 보존 범위를 재열기 뒤 제품별로 확인한다. |

일곱 화면은 기존 기능·작업 흐름 ID를 추가하지 않는다. 각 7관문은 0/49 동일 조건 완료이며 설치본 검수가 끝날 때까지 `not-observed`를 유지한다. 화면 37개도 전체 화면의 완전한 목록이 아니다. 이 추가 후 P0 작업 흐름 19개 중 11개만 선택 화면 계약에 연결되며, 연결되지 않은 8개는 후속 화면 조사 대상이다.

| 화면 계약이 아직 없는 P0 흐름 | 다음에 분리할 화면·팝업 |
| --- | --- |
| `IDEA-OFFICIAL-GAP-001` | 테스트 클래스·메서드 생성 선택창 |
| `IDEA-OFFICIAL-GAP-002` | 파일·폴더·클립보드 비교 선택과 Diff 창 |
| `IDEA-OFFICIAL-GAP-003` | IDE 복구 단계·캐시 무효화 팝업 |
| `IDEA-OFFICIAL-GAP-020` | Services 실행 구성·DB 세션 통합 화면 |
| `IDEA-OFFICIAL-GAP-059` | 업데이트 확인·다운로드·적용 창 |
| `IDEA-OFFICIAL-GAP-088` | VCS 활성화·루트 매핑 설정 |
| `IDEA-OFFICIAL-GAP-119` | 최근 프로젝트·창 선택과 재열기 |
| `IDEA-OFFICIAL-GAP-130` | 외부 파일 변경과 미저장 버퍼 충돌 창 |

위 목록은 화면별 계약을 작성할 **누락 목록**이다. 공식 문서 근거와 원본 입력을 확인하기 전에는 화면의 세부 배치를 확정하거나 기존 계약에 억지로 연결하지 않는다.
