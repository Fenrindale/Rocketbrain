# 0.46 설치본 대조 순서

이 표는 [30개 P0 화면 계약](requirements-coverage-ledger-20261202.md)의 이번 소스 변경을 실제 설치본에서 확인하기 위한 순서다. 원본 IntelliJ IDEA·DataGrip 2026.3과 Rocketbrain 설치 후보를 같은 화면 크기, 프로젝트 상태, 파일, 소유 DB 데이터로 연다. 각각의 제품 버전·설치 파일 해시·시험 프로필과 입력 전후 화면을 기록한다. Windows 잠금 해제 알림 전에는 입력하지 않는다.

| 순서 | 같은 조건에서 누를 경로 | 확인할 결과 |
| --- | --- | --- |
| J1 | Home·File의 Clone, Enterprise 계정 추가와 저장소 검색, 직접 URL, Cancel·실패·복제·Open·Trust·모델 선택 | 팝업 위치와 입력값 유지, 오류 표시, 프로젝트 트리·빌드 모델·Java 준비. 실제 서비스 조회 성공만으로 설치본 가져오기 성공을 판정하지 않는다. |
| J2 | 동일·다른 파일의 호출에서 Ctrl+호버·클릭, Ctrl+B·Ctrl+Shift+B·Ctrl+Alt+B·Ctrl+U, 복수 후보·Esc·뒤로 가기 | 링크·후보 팝업·정의 위치. 분석 중과 미해결 기호를 별도로 눌러 입력 도착·JDT 요청·빈 결과 안내를 구분한다. 사용자 프로필의 전역 클릭 실패도 같은 순서로 재현한다. |
| J3 | Settings > Menus and Toolbars와 상단 도구막대 오른쪽 클릭, 버튼 추가·이동·아이콘·삭제·복원 | Cancel·Apply·OK 전후 상단 배치, 명령 실행, 창 재시작 보존. View 옵션과 Main Menu 편집의 남은 차이를 기록한다. |
| J4 | Java Run/Debug 구성, gutter, 중단점, Watches 추가·프레임·스텝 전환·재실행 | Debug 창의 위치와 자동 평가값, 수동 Pause·오류, 이전 프레임의 늦은 응답, 재실행 뒤 Watch 보존. |
| D1 | MySQL·MariaDB 중앙 Data Sources and Drivers의 Test·Apply·Cancel, Explorer·테이블 더블클릭/F4·콘솔·그리드 제출 | 연결/오류, 중앙 탭과 하단 Output 위치, 실제 행 변경·재조회, 재시작 뒤 연결 상태. |
| D2 | PostgreSQL Test·Apply, Explorer 단일 선택/더블클릭/F4, 콘솔, 중앙 읽기 전용 탭의 새로고침·Retry | 소유 서버의 동일 테이블/뷰와 행, 탭 재사용·닫기·재연결, 쓰기 버튼 표시 조건. |
| D3 | SQLite 파일 Test·Apply, Explorer 소스·테이블·뷰 F4/더블클릭, 중앙 탭 새로고침 | 소유 시험 파일의 같은 행·500행 경계·파일 불변, 프로필 또는 스냅샷 변경 시 이전 탭의 오류. |

각 행은 원장의 진입점·활성 조건·화면/팝업·입력과 취소·오류·성공·재시작 일곱 관문에 원본, Rocketbrain, 같은 조건 비교의 증거를 따로 남긴다. 클릭 명령 등록, headless 서비스 시험, 소스 테스트는 설치본 화면 관문으로 옮기지 않는다. 자격 증명·사설 URL·회사 소스·원시 화면은 공개 저장소 밖에 둔다.
