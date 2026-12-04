# IntelliJ Home 빠른 동작과 설정 진입점

2026-12-04. [IntelliJ IDEA 2026.3의 격리 Home 관찰](idea-home-entry-cli-observation-20261203.md)에서는 가운데 `New Markdown File`·`Open File`·`Open Terminal`과 왼쪽 하단 `Plugins`·`Theme`의 존재 및 배치를 확인했다. 해당 버튼을 누른 뒤의 원본 대화창·초점·결과는 확인되지 않았다.

Rocketbrain의 빈 Java Home도 같은 두 영역에 이 다섯 동작을 둔다. `New Markdown File`은 Markdown 언어의 새 편집기를 열고, `Open File`은 파일 선택 명령, `Open Terminal`은 터미널 생성 명령에 연결한다. `Plugins`는 중앙 Settings의 Plugins 페이지, `Theme`는 현재 Code OSS 테마 선택 명령에 연결한다. Database Home의 비활성 Theme 버튼도 같은 명령으로 연결했다.

Home의 버튼 위치·레이블·명령 연결은 `test/desktop-workbench.test.js`의 소스 시험 2개가 확인했다. 원본의 각 버튼 클릭 뒤 팝업 구조와 Rocketbrain 설치본의 마우스 입력·결과는 대조하지 않았다. 특히 Theme 선택 팝업의 원본과 Code OSS 흐름은 동일하다고 판정하지 않는다. 같은 조건의 설치본 화면 수락 **0/322**는 그대로다.
