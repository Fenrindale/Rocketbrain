# Search Everywhere 범위와 필터 소스 점검

[IntelliJ IDEA 2026.3 Search Everywhere 공식 설명](https://www.jetbrains.com/help/idea/2026.3/searching-everywhere.html)은 두 번 Shift, All Places, 유형 필터, 외부 파일 절대 경로, Find 창으로 보내기를 구분한다. Git 탭은 고급 설정에서 켜서 브랜치·커밋을 찾는다.

이번 소스 변경은 `src/navigation.js`에서 사용자가 입력한 정확한 절대 파일 경로를 Files/All 탭에서 확인하고 열도록 연결했다. 외부 폴더 전체를 스캔하지 않는다. 파일명 후보의 상한을 1500개에서 20000개로 올려, 별도 비공개 시험 사본에서 확인한 파일 5766개가 범위에 들어오도록 했다. 파일 유형과 프로젝트 범위 필터는 결과 120개로 자르기 전에 적용한다. Text 검색도 파일 유형 필터를 읽기 전에 적용해, 앞쪽의 다른 유형 파일 120개 때문에 뒤의 일치 항목이 사라지지 않도록 했다.

`test/search-everywhere-popup.test.js`는 외부 절대 경로, Windows 경로, 5766번째 파일명 일치, 120개 앞선 Java 결과 뒤의 SQL 일치, 120개 외부 심볼 뒤의 프로젝트 심볼을 검증한다. 이는 소스 테스트이며 비공개 프로젝트를 Rocketbrain 설치본에서 실제 검색한 검증은 아니다.

검색 파일 수 20000개·Text 파일 수 600개 제한, 외부 라이브러리 파일 전체 색인, Git 탭의 세부 필터, Files/Classes 결과를 Find 창에 같은 결과 집합으로 보내는 흐름은 남아 있다. Text 탭의 Find 버튼은 질의어·텍스트 옵션·선택한 파일 종류·두 제외 폴더를 Code OSS Find in Files 명령에 넘겨 새 작업 공간 검색을 시작한다. 현재 팝업 결과나 선택 항목을 그대로 옮기지 않으며, Text 탭의 All Places도 외부 파일 범위를 넓히지 않는다. 소스 테스트로 전달 인수를 확인했지만 설치본의 팝업과 Find 결과를 원본과 대조하지는 못했다.
