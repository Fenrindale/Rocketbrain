# Desktop 0.166.0 키맵과 데이터 탭

0.166.0은 [키맵 기록](original-keymap-20261210.md)에서 찾은 차이를 고친 버전이다. 데이터 탭과 DataGrip 프로젝트 데이터 소스 가져오기 결함도 함께 고쳤다.

## 키

원본 키를 Rocketbrain에서 눌렀을 때 동작하는 키의 수는 다음과 같다. 모드별 `when` 조건을 적용해 소스의 기본 키 표로 셌다.

| 모드 | 0.165.0 | 0.166.0 |
| --- | --- | --- |
| IntelliJ IDEA 키 / Java 모드 | 259 / 393 | 278 / 393 |
| DataGrip 키 / Database 모드 | 250 / 390 | 274 / 390 |
| 원본에 없는 Rocketbrain 키 | 16개, 15개 | Alt+F4 하나 |

Alt+F4는 Windows의 창 닫기 키라서 남겼다.

Database 모드에서 아무 일도 없던 키를 원본처럼 연결했다. 연결하기 전에 원본에서 눌러 무엇이 열리는지 확인했다.

- Alt+1: Database Explorer로 간다.
- Ctrl+N: Search Everywhere가 Database 탭으로 열린다. DataGrip도 같다.
- Ctrl+Shift+E: Recent Locations가 열린다. 두 원본 모두 기록이 없어도 "Recent Locations (0)" 창을 띄운다. Rocketbrain은 지금까지 Java 모드에서만 위치를 기록했다.
- Ctrl+Alt+Y: Reload All from Disk.

두 모드에 새로 연결한 키다.

- Alt+\: 접힌 메인 메뉴를 File이 펼쳐진 상태로 연다.
- Ctrl+Shift+Alt+E: Search Everywhere의 Text 탭.
- Ctrl+= / Ctrl+-: 접힌 코드를 펼치거나 접는다. Ctrl+Shift+= / -는 전체, Ctrl+Alt+= / -는 하위까지, Ctrl+Shift+.는 코드 블록을 접는다.
- Shift+Alt+= / - / 0: 화면 확대, 축소, 원래대로. 지금까지는 Ctrl+= / Ctrl+- / Ctrl+Numpad0이었다.
- Ctrl+Numpad/ 줄 주석, Ctrl+Shift+Numpad/ 블록 주석
- 트리에서 Numpad+ 펼치기, Numpad- 접기
- Alt+Backspace 실행 취소, Shift+Alt+Backspace 다시 실행
- Insert 겹쳐 쓰기 전환
- Ctrl+Shift+Insert 붙여넣기 기록
- Ctrl+J(SQL 편집기) 라이브 템플릿 삽입, Ctrl+Alt+J 선택 영역 감싸기
- Alt+F3 찾기, Ctrl+Shift+L 이전 찾기
- 메뉴 키: 편집기 컨텍스트 메뉴
- Ctrl+Shift+': 아래쪽·오른쪽 도구 창 최대화

원본에 없는 Code OSS 키는 뺐다.

- 빠른 선택 창의 Ctrl+Alt+Home/End/PageUp/PageDown/Escape, Alt+Escape, Ctrl+Shift+Alt+Enter
- 목록의 Alt+End
- 열 선택의 Ctrl+Shift+Alt+PageUp/PageDown
- 터미널의 Alt+Space, Ctrl+Alt+G, Alt+C, Alt+R, Alt+W, Ctrl+Alt+PageUp/PageDown

## 데이터 탭

편집을 켠 데이터 탭을 닫았다가 같은 표를 다시 열면 셀을 고칠 수 없었다. 0.163.0부터 있던 결함이다.

닫힌 탭에서 마지막 초안 메시지가 늦게 올 수 있어서, 탭을 닫을 때 초안이 있다고 표시해 둔다. 그런데 초안이 오지 않아도 이 표시가 지워지지 않았다. 이제 2초 안에 초안이 오지 않으면 표시를 지운다. 트랜잭션도 없으면 세션을 닫아서, 다시 열 때 표를 새로 읽는다.

## DataGrip 프로젝트 데이터 소스

DataGrip이 새 데이터 소스를 저장할 때는 사용자 이름이 없을 수 있고, `working-dir`에 기본값 `$ProjectFileDir$`를 쓴다. Rocketbrain은 이런 데이터 소스를 건너뛰었다. 이제 가져오고, 사용자 이름은 비워 둔다. 다른 작업 폴더가 적힌 데이터 소스는 지금처럼 건너뛴다.

## 아직 남은 키

원본 키 가운데 IntelliJ 모드 115개, Database 모드 116개는 아직 동작하지 않는다. 그중 40여 개는 AI Assistant, UML, 이미지 편집기처럼 Rocketbrain에 없는 기능의 키다.

원본 창을 먼저 만들어야 하는 키도 있다.

- Ctrl+Shift+S: DataGrip은 OS 저장 창이 아니라 자체 Copy 창을 연다.
- Ctrl+Alt+F12: 파일 경로 팝업
- Ctrl+Shift+Alt+L: Reformat File 창

그 밖에 Database 모드의 Ctrl+Alt+] / [(다음·이전 프로젝트 창)과 결과 표 키가 남아 있다.
