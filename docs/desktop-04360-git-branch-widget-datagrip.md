# Desktop 0.436.0: DataGrip 모드의 Git Branch 위젯

DataGrip 모드의 Status Bar Widgets와 상태 표시줄 메뉴에도 Encoding 다음에 Git Branch가 생겼다. 켜면 Git 저장소인 프로젝트에서 상태 표시줄에 현재 브랜치가 보이고, 누르면 Branches 팝업이 열린다. 0.433.0에서는 IntelliJ IDEA 모드에만 두었다.

## 원본에서 본 것

2026-12-20에 보았다.

- DataGrip 2026.3의 격리 프로젝트 grid-observe(Git 저장소)에서 상태 표시줄을 오른쪽 단추로 누르자, 위젯 목록에 Git Branch가 Encoding과 Read-Only Attribute 사이에 꺼진 채 있었다.
- 2026-12-18에 기록한 DataGrip 주 메뉴의 View ▸ Appearance ▸ Status Bar Widgets에도 Git Branch가 Encoding과 Read-Only Attribute 사이에 있다. 0.433.0 문서에 DataGrip에는 이 위젯이 없다고 쓴 것은 기록을 잘못 읽은 것이다.
- Git Branch를 켜자 상태 표시줄에서 MCP Server 아이콘 다음, 읽기 전용 자물쇠 앞에 브랜치 이름이 섰다. 위에 머물자 "Git Branch:" 뒤에 브랜치 이름이 보였다. 확인한 뒤 다시 껐다.

## 바뀐 것

- desktop/workbench/rocketbrainToolWindowLayouts.ts: DataGrip 모드의 위젯 목록에서 Encoding 다음에 Git Branch를 둔다. 주 메뉴와 상태 표시줄 메뉴가 이 목록을 함께 쓴다.
- desktop/workbench/rocketbrainTitlebar.ts: Git Branch 위젯을 IntelliJ IDEA 모드에서만 세우던 조건을 뺐다. 처음에 꺼져 있는 것, 저장소가 없으면 위젯이 서지 않는 것, 누르면 Branches 팝업이 열리는 것은 0.433.0과 같다.

## 원본과 다른 점과 내가 정한 것

- 원본은 두 제품 모두 Git 저장소인 프로젝트에서만 보았다. 저장소가 없는 프로젝트에서 원본 목록에 Git Branch 줄이 있는지는 보지 않았다. IntelliJ IDEA 모드처럼 DataGrip 모드도 저장소가 없어도 줄을 둔다. 그때 위젯은 상태 표시줄에 서지 않는다.
- 원본은 두 제품이 따로 설정을 둔다. Rocketbrain은 상태 표시줄 항목마다 켜고 끈 값을 하나로 기억하므로, 한 모드에서 켠 Git Branch는 다른 모드에서도 켜져 있다.

## 시험

- test/desktop-git-branch-widget.test.js: DataGrip 모드에서도 위젯이 브랜치 이름으로 서고, 처음에는 꺼져 있는 것.
- test/desktop-workbench.test.js: DataGrip 모드의 Status Bar Widgets와 상태 표시줄 메뉴에서 Git Branch가 Encoding 다음, Read-Only Attribute 앞에 있는 것.

## 설치본 결과

설치본 확인 전.
