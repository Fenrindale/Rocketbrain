# P0 화면 계약 8: 테스트·비교·복구·Services·업데이트·VCS·프로젝트·파일 충돌

2026-12-03. 앞선 [37개 화면 계약](p0-screen-contracts-round7-20261203.md)에 남은 P0 작업 흐름 여덟 개의 화면 계약을 추가한다. 근거는 링크한 IntelliJ IDEA 2026.3 공식 도움말과 JetBrains 지원 문서다. 이 문서는 앞으로 원본과 Rocketbrain에 같은 입력을 보내 검수할 항목이다. 원본 또는 Rocketbrain 설치본의 이번 직접 입력 결과가 아니며, 각 관문의 `pairedSameConditions`는 `not-observed`다. 조건부 플러그인·설치 방식·버전에 따라 달라지는 화면은 원본에서 분기를 먼저 확인한다.

## 1. IntelliJ IDEA Create Test 대화창

[테스트 생성](https://www.jetbrains.com/help/idea/2026.3/create-tests.html)은 프로덕션 코드의 Alt+Enter > Create Test, 테스트 라이브러리 선택과 누락 시 Fix, 이름·대상 패키지·fixture·메서드 선택, 테스트 루트의 생성 결과를 설명한다. `IDEA-OFFICIAL-GAP-001`과 연결한다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | Java 클래스에서 Alt+Enter > Create Test와 Ctrl+Shift+T의 Create New Test 진입, 테스트 루트의 New > Java Class 및 Alt+Insert > Test Method를 각각 연다. |
| 활성 조건 | Maven·Gradle, 이미 있는 테스트, 테스트 루트 유무, JUnit/TestNG 라이브러리 유무와 다른 메서드 수를 나눈다. |
| 팝업/배치 | Create Test의 Testing library, Fix, Class name, Superclass, Destination package, setUp/tearDown, inherited methods, 대상 메서드 목록과 초점을 기록한다. |
| 입력·취소 | 라이브러리·이름·패키지·메서드·fixture를 바꾸고 Fix, OK, Cancel, Escape를 실행해 적용 시점과 파일·빌드 설정의 변경 여부를 확인한다. |
| 오류 | 라이브러리 획득 실패, 같은 이름의 클래스, 쓰기 불가 테스트 루트와 생성 중 취소에서 오류 문구와 파일·의존성의 부분 변경을 확인한다. |
| 성공 | 선택한 테스트 클래스·메서드가 Test Sources Root에 생성되고 Maven의 의존성 추가와 Gradle의 수동 설정 안내가 실제 빌드 결과에 맞는지 확인한다. |
| 재시작 | 생성 파일·테스트 루트·선택 프레임워크·Ctrl+Shift+T의 프로덕션↔테스트 이동이 재열기 뒤 유지되는지 확인한다. |

## 2. IntelliJ IDEA Compare Files·Folders·Clipboard와 Diff Viewer

[파일·폴더 비교](https://www.jetbrains.com/help/idea/2026.3/comparing-files-and-folders.html)와 [Diff Viewer](https://www.jetbrains.com/help/idea/2026.3/differences-viewer.html)는 Project의 Ctrl+D, Compare With…, Compare with Clipboard, 폴더 Diff의 상·하단과 두/세 화면 비교를 설명한다. `IDEA-OFFICIAL-GAP-002`에 연결한다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | Project에서 두 파일·두 폴더를 선택해 Ctrl+D, 한 파일에서 Compare With…, 편집기에서 Compare with Clipboard, 빈 Diff의 붙여넣기 경로를 각각 연다. |
| 활성 조건 | 파일/폴더 선택 수, 로컬·VCS 버전, 텍스트·바이너리·외부 파일, 클립보드 비어 있음, 쓰기 가능 여부를 나눈다. |
| 팝업/배치 | 비교 대상 선택창, 두/세 화면 파일 Diff, 폴더의 위 파일 목록·아래 내용 Diff, 필터·동기화·Swap Sides·별도 창 배치를 기록한다. |
| 입력·취소 | 대상 파일을 바꾸고 Diff의 탐색·Swap Sides·세 번째 파일·폴더 필터·선택/전체 동기화와 Esc/Cancel을 실행한다. 변경 적용은 소유 시험 파일에서만 한다. |
| 오류 | 없는 대상, 읽기 전용 파일, 대량/바이너리 비교, 비교 중 외부 수정에서 메시지·부분 적용·원본 파일 보존을 확인한다. |
| 성공 | 차이 행·줄과 좌우 방향이 실제 파일에 맞고, 승인한 변경만 대상 파일에 적용되며 닫기 뒤 원래 편집 상태가 맞는지 확인한다. |
| 재시작 | 열려 있던 Diff 탭/창, 비교 대상·폴더 필터·뷰어 옵션과 승인한 파일 변경의 재열기 결과를 확인한다. |

## 3. IntelliJ IDEA Repair IDE 단계와 Invalidate Caches

[Repair IDE](https://www.jetbrains.com/help/idea/2026.3/repair-ide.html)와 [Invalidate Caches](https://www.jetbrains.com/help/idea/2026.3/invalidate-caches.html)는 프로젝트별 복구 단계, 단계마다 완료 선택, 마지막의 전체 캐시 무효화·재시작을 구분한다. `IDEA-OFFICIAL-GAP-003`에 연결한다. 캐시를 실제 삭제하는 시험은 격리 프로필과 재생성 가능한 프로젝트에서만 한다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | File > Cache Recovery > Repair IDE, Project 파일의 Repair IDE on File, File > Invalidate Caches를 각각 연다. |
| 활성 조건 | 열린 프로젝트·단일 파일 선택, 인덱싱 중/완료, 공유 인덱스 유무, 여러 프로젝트가 열린 상태를 나눈다. |
| 팝업/배치 | 복구 알림의 Everything Works Now·Rescan Project Indexes·Reopen Project and Re-sync·Drop Shared Indexes·전체 재색인·More와 Invalidate Caches 대화창 옵션을 단계별로 기록한다. |
| 입력·취소 | 각 단계 뒤 완료/계속을 선택하고 Invalidate and Restart·Just restart·닫기를 나눠 프로젝트·다른 프로젝트 캐시의 영향을 확인한다. |
| 오류 | 색인·재동기화 실패, 재시작 실패, 복구 도중 취소/종료에서 메시지·재진입 단계·프로젝트 파일 보존을 확인한다. |
| 성공 | 선택한 단계가 실제 파일 동기화·인덱스·프로젝트 모델을 갱신하고 Java 선언 탐색이 복구되는지 동일한 호출 위치로 확인한다. |
| 재시작 | 재시작 뒤 프로젝트와 Java 모델, 복구 알림/진행 단계, 선택한 캐시 범위의 재생성 상태를 확인한다. |

## 4. IntelliJ IDEA Services 도구창의 실행 구성과 DB 세션

[Services 도구창](https://www.jetbrains.com/help/idea/2026.3/services-tool-window.html)과 [DB 세션](https://www.jetbrains.com/help/idea/2026.3/managing-connection-sessions.html)은 Add Service·Group By·별도 탭/창, Run/Debug 구성과 데이터 소스·세션·클라이언트를 설명한다. `IDEA-OFFICIAL-GAP-020`에 연결한다. 2026.3의 SQL 결과 위치는 별도 Database Output 설정에 따라 달라질 수 있으므로 원본에서 확인한다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | View > Tool Windows > Services/Alt+8, 실행 구성의 Add Service, DB 탐색기 연결 뒤 Services와 Query Console에서 각각 연다. |
| 활성 조건 | Run/Debug 유형의 Services 포함 여부, 데이터 소스/세션 연결 여부, DB 플러그인·Ultimate 조건, 실행 중 프로세스와 쿼리 결과 설정을 나눈다. |
| 팝업/배치 | 왼쪽 서비스 트리와 Group By·Filter·Open in New Tab·Configure Services Tool Window, 오른쪽 실행/세션 상세·툴바, 데이터 소스→세션→클라이언트 계층을 기록한다. |
| 입력·취소 | 실행 구성 추가·숨기기·별도 창 이동, Run/Debug/Stop/Rerun, 세션 연결·해제·콘솔 선택·트랜잭션 선택과 취소/되돌리기를 실행한다. |
| 오류 | 실행 구성 누락, DB 연결 실패, 세션 끊김, 실행·쿼리 오류에서 해당 서비스 노드·상세·결과 영역과 재시도 진입점을 확인한다. |
| 성공 | 선택한 구성·DB 세션만 제어되고 실제 프로세스/연결·클라이언트·출력 위치와 Services의 상태 표시가 일치하는지 확인한다. |
| 재시작 | 포함/숨김 유형·그룹/별도 탭, 구성·데이터 소스·세션 껍데기와 실제 재연결/재실행 여부를 구분해 확인한다. |

## 5. IntelliJ IDEA Updates 설정·알림·확인 창

[IntelliJ 업데이트](https://www.jetbrains.com/help/idea/2026.3/update.html)는 독립 설치와 Toolbox 관리의 차이, 상단 Update 버튼·Help > Check for Updates·Settings > Updates, 다운로드/적용/재시작 및 무시·연기 흐름을 설명한다. `IDEA-OFFICIAL-GAP-059`에 연결한다. 원본 제품 업데이트를 실제 적용하는 시험은 하지 않고, 소유 Rocketbrain 시험 릴리스에서 적용 결과를 따로 검증한다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 상단 Update IntelliJ IDEA 알림, Help > Check for Updates, Settings > Appearance & Behavior > System Settings > Updates를 독립 설치와 Toolbox 관리 설치에서 구분한다. |
| 활성 조건 | 사용 가능한 업데이트 없음/있음, 오프라인, 무시한 버전, 안정/베타/EAP 채널, Toolbox 관리 여부와 플러그인 업데이트를 나눈다. |
| 팝업/배치 | 업데이트 알림·버전/릴리스 설명·선택 버튼, Settings의 확인 주기/채널/무시 목록, 다운로드 진행과 재시작 안내의 위치·초점을 기록한다. |
| 입력·취소 | Check for Updates·업데이트/별도 설치/연기/무시, 채널 변경·무시 해제, 다운로드 중 취소·닫기와 재시작 승인/연기를 시험한다. |
| 오류 | 네트워크 단절, 손상된/서명 불일치 패키지, 디스크 공간 부족, 설치 권한 실패에서 기존 앱 유지·재시도·롤백 메시지를 확인한다. |
| 성공 | 소유 Rocketbrain 시험 릴리스에서 승인한 버전만 설치되고 재시작 뒤 표시 버전·내장 확장·사용자 설정이 일치하는지 확인한다. 원본은 화면 흐름만 관찰한다. |
| 재시작 | 업데이트 적용/연기·무시/채널 설정·최근 프로젝트·What's New 탭의 재시작 결과를 설치 방식별로 기록한다. |

## 6. IntelliJ IDEA VCS 활성화와 Directory Mappings

[VCS 활성화](https://www.jetbrains.com/help/idea/2026.3/enabling-version-control.html)와 [Directory Mappings](https://www.jetbrains.com/help/idea/2026.3/settings-version-control-directory-mappings.html)는 Alt+` 또는 VCS 메뉴, Add VCS Directory Mapping, Unregistered roots와 Git 변경 창의 관계를 설명한다. `IDEA-OFFICIAL-GAP-088`에 연결한다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | VCS/Alt+` > Enable Version Control Integration, Settings > Version Control > Directory Mappings, 미등록 루트 알림의 Add roots를 각각 연다. |
| 활성 조건 | VCS 플러그인 유무, 루트 `.git` 유무, 여러 루트·중첩 저장소, 이미 연결된 루트·무효 경로를 나눈다. |
| 팝업/배치 | VCS 선택창과 프로젝트 설정 파일 공유 알림, Directory Mappings 표·Add/Edit/Remove·Unregistered roots 표시·경로 선택창을 기록한다. |
| 입력·취소 | Git 연결, 하위/다른 루트 추가·VCS 변경·None·Remove, Add roots·Ignore, Apply/Cancel 후 매핑·Git 창 변화를 확인한다. |
| 오류 | Git 실행 파일 없음, 없는/이동된 루트, 중복·중첩 매핑, 권한 문제에서 메시지·기존 매핑·변경 목록 보존을 확인한다. |
| 성공 | 각 디렉터리가 선택한 VCS에만 연결되고 Git/Commit 창의 브랜치·변경 파일·로그가 실제 저장소와 일치하는지 확인한다. |
| 재시작 | 루트 매핑·Ignore·프로젝트 설정 파일 선택과 Git/Commit 상태가 재열기 뒤 보존·재탐지되는지 확인한다. |

## 7. IntelliJ IDEA 최근 프로젝트와 창 전환

[프로젝트 열기·전환](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html)과 [System Settings](https://www.jetbrains.com/help/idea/2026.3/system-settings.html)는 Home 최근 목록·그룹, File > Recent Projects, Window 프로젝트 목록과 Next/Previous Window, 새 창/현재 창/Ask·재시작 복원을 설명한다. `IDEA-OFFICIAL-GAP-119`에 연결한다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | Home 최근 프로젝트 검색/그룹, File > Recent Projects, 상단 프로젝트 위젯, Window > 프로젝트/Next/Previous Window를 각각 연다. |
| 활성 조건 | 프로젝트 0/1/여러 개, 이미 열린 프로젝트, 최근 경로 이동·삭제, Open project in=Ask/New/Current와 Reopen projects on startup을 나눈다. |
| 팝업/배치 | Home 목록·검색·그룹 메뉴, 최근 프로젝트 팝업, 현재/새 창 선택, Window 메뉴의 창 목록·활성 표시를 기록한다. |
| 입력·취소 | 최근 항목 선택/그룹 이동·검색, 창 전환 Ctrl+Alt+]/[, 프로젝트 열기/닫기·취소·현재/새 창 선택을 각각 실행한다. |
| 오류 | 최근 경로 없음·프로젝트 설정 손상·이미 열린 창·열기 실패에서 메시지와 기존 창·프로젝트 상태 보존을 확인한다. |
| 성공 | 선택한 프로젝트가 요청한 창에서 활성화되고 최근 목록·그룹·열린 창 수·프로젝트 트리가 실제 상태와 일치하는지 확인한다. |
| 재시작 | 다시 열기 설정별로 열린 여러 프로젝트/창, Home 표시, 최근 목록·그룹·마지막 활성 프로젝트가 보존되는 범위를 확인한다. |

## 8. IntelliJ IDEA 외부 파일 변경과 미저장 버퍼 충돌 창

[System Settings의 외부 변경 동기화](https://www.jetbrains.com/help/idea/2026.3/system-settings.html)와 JetBrains [파일 캐시 충돌 설명](https://support.jetbrains.com/hc/en-us/articles/40251374219282--File-cache-conflict-popup-steals-focus-when-using-Git-from-a-terminal)은 저장되지 않은 편집 버퍼와 외부 파일 변경이 겹친 경우의 감지·판단을 설명한다. `IDEA-OFFICIAL-GAP-130`에 연결한다. 지원 문서의 버튼 이름과 2026.3 실제 설치본의 차이는 직접 관찰할 때 확정한다. 원본·Rocketbrain 각각 소유한 임시 파일을 사용한다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 열린 파일에 저장 전 편집을 남기고 별도 프로세스에서 같은 파일을 바꾼 뒤 IDE 창/탭 재활성화와 Project Synchronize를 각각 시험한다. |
| 활성 조건 | 깨끗한/더러운 버퍼, 외부 수정/삭제/이동, 동기화 설정·자동 저장, 같은 내용으로 되돌린 파일과 읽기 전용 상태를 나눈다. |
| 팝업/배치 | 충돌 알림/창의 파일 경로·메모리/디스크 버전·Load FS Changes·Keep Memory Changes·Show Difference 후보, Diff/병합 화면과 초점을 기록한다. |
| 입력·취소 | 디스크 버전 수용, 메모리 버전 유지, 차이 보기/선택적 병합, 닫기·재시도·다시 열기를 각각 수행해 버퍼와 디스크 해시를 비교한다. |
| 오류 | 외부 파일 삭제·동기화 실패·충돌 중 추가 수정·쓰기 거부에서 메시지와 보존된 버전·복구 진입점을 확인한다. |
| 성공 | 선택한 버전만 버퍼/디스크에 남고 미선택 편집을 조용히 덮지 않으며 Diff 결과와 Undo/Local History가 일치하는지 확인한다. |
| 재시작 | 해결/미해결 충돌, 동기화·자동 저장 설정, 편집 버퍼와 실제 파일 내용이 재열기 뒤 어떻게 복원되는지 확인한다. |

이 여덟 화면은 새 기능 ID가 아니다. 기존 216개 기준 기능과 181개 독립 작업 흐름을 유지하며 선택 화면만 45개·315관문으로 확장한다. P0 작업 흐름 19개에는 각각 하나 이상의 선택 화면 계약이 연결되지만, 181개 전체 흐름의 화면 전수조사가 끝났다는 뜻은 아니다. 이번 원본·Rocketbrain 설치본 동일 조건 완료 관문은 0/56, 선택 화면 전체는 0/315다.
