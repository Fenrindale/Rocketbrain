# JetBrains 설정 가져오기 소스 후보 (0.62)

## 요구사항 근거

IntelliJ IDEA와 DataGrip은 첫 실행에서 이전 IDE의 설정을 찾고 가져올 항목을 선택하게 한다. 이전 프로필이 오래되었으면 Other Options에서 찾을 수 있다. 수동 가져오기는 설정 디렉터리 또는 내보낸 ZIP을 대상으로 한다. 공식 문서는 ZIP에 키맵·코드 스타일·테마·라이브 템플릿·플러그인 ID 등이 포함될 수 있다고 설명한다.

- [IntelliJ IDEA 첫 실행](https://www.jetbrains.com/help/idea/run-for-the-first-time.html)
- [DataGrip 첫 실행](https://www.jetbrains.com/help/datagrip/run-for-the-first-time.html)
- [IntelliJ IDEA 설정 내보내기와 가져오기](https://www.jetbrains.com/help/idea/sharing-your-ide-settings.html)
- [DataGrip 설정 경로와 수동 가져오기](https://www.jetbrains.com/help/datagrip/configuring-project-and-ide-settings.html)
- [IntelliJ IDEA 설정 디렉터리](https://www.jetbrains.com/help/idea/directories-used-by-the-ide-to-store-settings-caches-plugins-and-logs.html)

## 이번 연결 범위

`BOTH-WF-FIRST-RUN-001` 및 `P0-SCREEN-031/032`의 JetBrains IDEs 선택에서 `%APPDATA%\JetBrains`의 IntelliJ IDEA·DataGrip 설정 프로필을 나열한다. 오래된 프로필은 별도 Other Options로 표시한다. 첫 실행과 `File > Manage IDE Settings > Import Settings…` 모두 프로필, 내보낸 ZIP, 기존 EditorConfig를 선택할 수 있다. 모든 경로에서 미리보기 뒤에 선택한 항목만 전역 설정에 적용한다. Back·Escape·Cancel은 미리보기 토큰을 폐기한다.

설정 디렉터리와 ZIP에서는 IDE 수준 `codestyles/Default.xml`의 기본 들여쓰기 방식·너비만 변환한다. ZIP은 추출하지 않고 파일명·중복·경로 이탈·암호화·심볼릭 링크·압축 해제 크기를 검사하며, 선택한 코드 스타일 항목의 CRC를 검증한다. 여러 코드 스타일 중 기본값을 판별하지 못하면 가져올 항목이 없는 것으로 표시한다. 적용 직전 원본 해시와 대상 설정을 다시 확인하고, 일부 적용 후 오류가 나면 앞서 바꾼 값을 복구한다.

키맵, 테마, 플러그인, 계정, 데이터 소스, 최근 프로젝트, 언어별 코드 스타일은 아직 변환하지 않는다. 따라서 원본의 전체 항목 선택과 결과 화면에 대한 동등성은 달성하지 않았다. 실제 사용자 설정 내용이나 비밀값을 조사하지 않았고, 실제 설치본 입력도 확인하지 않았다.

## 검증과 남은 작업

합성 IDEA·DataGrip 설정 디렉터리와 ZIP으로 탐색, 이전 버전 분리, 미리보기·취소·선택 적용·변경 감지, ZIP 거부 조건을 시험했다. Workbench 테스트는 첫 실행과 수동 재진입의 버튼 흐름을 확인했다. Windows 잠금 해제 알림 전이라 Craft Anything CLI 화면 관찰 및 원본·Rocketbrain 설치본의 동일 조건 대조는 하지 않았다. `P0-SCREEN-031/032`는 부분 소스 연결이며 화면 수락 **0/315**를 유지한다.

다음 관문은 격리된 IntelliJ IDEA·DataGrip 시험 프로필에서 실제 내보낸 ZIP과 첫 실행 선택 화면을 관찰한 뒤, 지원 항목을 늘리고 같은 입력으로 설치본을 비교하는 것이다.
