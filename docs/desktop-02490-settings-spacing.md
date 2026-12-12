# Desktop 0.249.0 설정 페이지의 세로 간격

설정 창 페이지의 제목 줄 높이, 첫 묶음 자리, 체크 상자와 라디오 단추 줄 간격, 값 칸 줄 간격, 묶음 사이 간격을 원본 DataGrip과 IntelliJ IDEA에 맞췄다.

## 원본 기록

기존 기록의 컴포넌트 좌표로 쟀다. 좌표는 페이지 영역 위끝(기록의 y 40)에서 잰 값이고, 줄은 가운데, 묶음 제목은 위끝이다.

- `orig-dg/settings-code-editing-0247.json`: 제목과 Back, Forward, Pin Window 단추가 34px 높이 띠에 있고 가운데가 17~18px이다. 첫 묶음 제목은 띠 11px 아래(45)에 있다. 체크 상자 줄과 라디오 단추 줄은 25px 높이로 29px마다 있다. 값 칸과 목록 줄은 34px 높이로 40px마다 있다. 줄 아래끝에서 다음 묶음 제목까지 28px이고, 라디오 단추 묶음 다음 줄은 37px 뒤에 있다.
- `orig-dg/settings-editor-general-0245.json`, `orig-idea/settings-editor-general-0245.json`, `orig-dg/settings-editor-appearance-0229.json`, `orig-idea/settings-editor-appearance-0229.json`: 체크 상자와 라디오 단추 29px, 값 칸 40px 간격이 같다. Soft-wrap these files: 줄은 패턴 상자 가운데가 체크 상자 가운데와 같고, 상자 아래 안내 글 다음 줄은 안내 글 10px 아래에서 시작한다.
- `orig-dg/settings-frame-keymap-0238.json`, `orig-dg/settings-advanced-0237.json`: 다른 페이지도 첫 줄이 제목 띠 11px 아래에서 시작한다.

## 0.248.0까지

- 체크 상자 칸에 다른 입력 칸의 최소 높이 29px이 적용돼 체크 상자 줄이 37px마다 있었다. 라디오 단추는 22px마다 있었다.
- 제목 줄이 56px 높이라 제목 가운데가 27.5px, 첫 묶음이 76px에 있었다. Editor › Code Editing 아래쪽 값 칸은 원본보다 40px 넘게 아래에 있었다.
- 값 칸 줄은 38px마다, 묶음 사이는 원본보다 6px 좁았다.

## 바꾼 것

- 체크 상자 줄은 25px 높이와 위아래 2px 여백으로 29px마다 선다. 라디오 단추도 25px 높이로 29px마다 선다. 한 줄에 나란히 놓인 라디오 단추 줄도 체크 상자 줄과 같다.
- 값 칸과 목록 줄은 위아래 5px 여백으로 40px마다 선다.
- 제목 줄은 34px 높이이고 페이지 내용은 그 11px 아래에서 시작한다. Back, Forward, Pin Window 단추도 제목과 같은 높이에 있다. Advanced Settings의 검색 줄은 새 제목 줄 바로 아래에 붙는다.
- 두 번째 묶음부터는 위에 26px을 둬 줄 아래끝에서 28px 뒤에 시작한다. 이름 아래 라디오 단추 묶음 다음 줄은 6px을 더 둔다.
- Soft-wrap these files: 줄의 패턴 상자는 체크 상자와 가운데가 같고 다음 줄은 안내 글 10px 아래에서 시작한다.

설치된 0.248.0에 이 CSS를 넣어 잰 값은 두 모드의 Editor › Code Editing에서 원본과 3px 안, Editor › General에서 Trailing spaces 줄까지 3px 안, Editor › General › Appearance에서 Opacity 줄까지 2px 안, Database › Data Editor and Viewer에서 글꼴 줄까지 2px 안이었다.

## 시험

- `test/settings-page-title-layout.test.js`: 실제 브라우저에서 renderer와 같은 구조로 만든 Editor › Code Editing 페이지의 제목, 단추, 묶음, 체크 상자, 라디오 단추, 값 칸 자리가 원본 기록과 2.5px 안인지 본다. 고치기 전 CSS에서는 최대 50px 차이로 실패한다. 체크 상자 줄과 라디오 단추가 29px마다 있는지도 따로 본다.

## 남은 차이

- 원본은 들여 쓴 값 칸 묶음이 끝난 뒤 8px을 더 둔다. 그 다음 줄이 원본보다 6~7px 위에 있다(Editor › General › Appearance의 Show CSS color preview as background, Data Editor and Viewer의 Alternate row colors). 들여 쓰지 않은 값 칸 다음 줄(Suppress with @SuppressWarnings)은 원본과 같다.
- Editor › General의 Keep trailing spaces on caret line 다음 줄은 원본에서 37px 뒤지만 29px 뒤에 있다.
- Advanced Settings는 검색 줄 다음 첫 묶음까지 원본보다 11px 넓고, 설명이 있는 줄의 간격은 따로 맞추지 않았다.
- 설정 창 트리의 스크롤 막대는 원본보다 두껍다.

## 설치본 결과

CI 49014953150에서 만든 0.249.0(설치 파일 SHA-256 3b728f96afe6d2512530bd76b6c6000c5d24e4a7d06ae57b446b3d0a4b554a12)을 설치해 확인했다.

- Java 모드 Editor › Code Editing: 제목 줄이 34px 높이이고 제목과 Back, Forward, Pin Window 단추의 가운데가 17px이다. 묶음은 45, 182, 261, 458, 656에, 체크 상자는 84, 113, 142, 221, 388, 417, 616에, 라디오 단추는 322, 351에, 값 칸은 502, 542, 582, 701에 있다. 원본과 3px 안이다.
- Database 모드 Data Editor and Viewer: Limitations 45, Limit page size to 89, 값 칸 128, 169, 209, Show first 249, Controls Customization 295, Enable paging 334, 그리드 위치 목록 368, Show the quick actions 402, Enable customization 431, Data Presentation 471, Use custom font 510, 글꼴 줄 545다. 원본과 2.5px 안이다.
- Enable paging in in-editor results를 눌러 켜자 Revert changes가 나타났고, 다시 눌러 처음 값으로 돌렸다. 설정 창은 Escape로 닫았다.
