# 고급 설정의 검색 미리보기 상한: 소스 확인

2026-12-06. [IntelliJ IDEA 2026.3](https://www.jetbrains.com/help/idea/2026.3/advanced-settings.html)와 [DataGrip 2026.3](https://www.jetbrains.com/help/datagrip/2026.3/advanced-settings.html)의 Advanced Settings > Find / Replace에는 “Maximum number of results to show in Find in Files/Show Usages preview”가 있다. 기본값은 100이다. DataGrip UI 컨트롤 원장의 해당 행은 `DG-UI-advanced-settings:T14R2`다.

Rocketbrain의 Settings > Advanced Settings에 Editor Tabs와 Find / Replace 구획을 표시하고, 이 값을 응용 프로그램 설정으로 저장한다. Apply 전에 Cancel하면 저장하지 않으며 1~10000의 정수만 받는다. Find in Files와 Replace in Files 미리보기 검색 요청 및 표시 상한에 값을 사용한다. Show Usages 팝업은 같은 값까지만 보여주고 초과 결과는 기존 Find 창 동작으로 열 수 있게 한다. 설정 검색은 구획 이름도 찾는다.

소스 시험은 설정 단계·취소·적용·검색 요청 상한·표시 행 상한을 확인한 Workbench 집중 시험 1/1, Show Usages 제한·Find 전달을 포함한 팝업 시험 13/13이 통과했다. 확장 빌드는 통과했다. 이는 소스 경로 확인이다. 원본 제품의 실제 설정 UI와 Rocketbrain 설치본에 같은 입력을 보내 비교한 결과는 **0건**이며, 컨트롤의 위치·스타일·팝업 동등성은 수락하지 않았다.

다음 입력 관문은 Advanced Settings 진입, Find / Replace까지의 이동, 20으로 변경 후 Apply, Find in Files에서 21개 이상 일치, Show Usages에서 21개 이상 사용처, Find 전체 결과 이동, 설정 재진입 후 값 유지, Cancel로 값 되돌리기다. 정확한 실행 파일·창과 공개 fixture를 확인한 뒤 Craft Anything CLI 관찰 절차로 원본과 설치본을 따로 기록한다.
