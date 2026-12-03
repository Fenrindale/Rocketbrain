# 메인 메뉴 배치 0.48 소스 후보

기준은 [IntelliJ IDEA 2026.3 직접 관찰](idea-view-settings-cli-followup-20261203.md)이다. 격리 프로필의 Settings > Appearance에서 `Hide under Hamburger Button`, `Merge with Main Toolbar`, `Show above Main Toolbar` 순서를 확인했다. Merge와 Show above의 Cancel, Apply, OK, 재시작 결과를 직접 기록했다. Hide 상태의 원본 적용 결과는 아직 관찰하지 않았다. 이번 변경 중 Windows가 잠겨 원본 또는 Rocketbrain 설치본에는 입력하지 않았다.

Rocketbrain은 같은 Appearance 페이지에 세 선택지를 놓는다. 선택은 Cancel에서 버리고 Apply 또는 OK에서 프로필에 저장한다. Merge는 Code OSS 메뉴와 프로젝트·실행 툴바를 첫 줄에 놓는다. Show above는 메뉴와 창 제어를 첫 줄, 툴바를 둘째 줄에 놓도록 제목 표시줄 높이와 격자를 함께 바꾼다. Hide는 Code OSS의 실제 compact 메뉴를 상단 왼쪽으로 이동한다. 메뉴 명령은 기존 Code OSS 메뉴 모델을 사용한다. [고정된 Code OSS 제목 표시줄](https://github.com/microsoft/vscode/blob/e646868227c3e3a9e3f24277c8c7220be42c0be7/src/vs/workbench/browser/parts/titlebar/titlebarPart.ts)과 [compact 메뉴](https://github.com/microsoft/vscode/blob/e646868227c3e3a9e3f24277c8c7220be42c0be7/src/vs/workbench/browser/parts/activitybar/activitybarPart.ts)의 MIT 소스 인터페이스만 사용했다. JetBrains 코드와 자산은 사용하지 않았다.

`node --test test/desktop-workbench.test.js`는 137/137 통과했다. 새 시험은 메뉴 배치 변경, Cancel 폐기, Apply 상태, 재시작 보존, compact 메뉴의 상단 이동을 모의 Code OSS DOM에서 확인한다. CSS 실제 배치, 원본 Hide 흐름, 설치본의 메뉴 클릭·팝업·포커스·재시작은 아직 직접 검증하지 않았다. 따라서 P0 화면과 View 사용자 지정 관문은 완료로 올리지 않는다.

고정된 VSCodium 원본 번들의 SHA-256은 잠금 전 기록된 `8d84032a329de378286c48b1524a126eb080b96b45ef5cf300c62f85884a1fd5`와 일치했고, 제목 표시줄 높이 패치 지점은 한 곳이었다. 임시 복사본을 만들고 정리하는 컴파일 번들 검증 명령은 자동 승인 검토가 `blocked by policy`라는 이유만 제시하며 거부해 실행되지 않았다. 같은 정리 명령을 재시도하지 않았다. 전체 패키징과 설치본 조작은 이 변경의 검증 범위 밖이다.
