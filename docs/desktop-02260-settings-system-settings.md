# Desktop 0.226.0 Settings > System Settings 페이지

0.226.0에서는 Settings > Appearance & Behavior > System Settings 페이지를 IntelliJ IDEA와 DataGrip 원본의 줄과 묶음대로 바꿨다.

## 원본 기록

IntelliJ IDEA 2026.3과 DataGrip 2026.3의 Settings에서 System Settings를 열어 화면과 구성요소를 기록했다(`orig-idea/settings-system-0222.png`, `orig-dg/settings-system-0222.png`와 각 `tree-settings-system-0222.json`). 두 원본의 페이지는 같다.

- 맨 위: Confirm before exiting the IDE(켬), 그 아래 한 줄에 "When closing a tool window with a running process:"와 Terminate process, Disconnect, Ask(고름) 라디오 단추.
- Project 묶음: Reopen projects on startup(켬), 한 줄에 Open project in과 New window, Current window, Ask(고름), Default project directory 입력란과 그 아래 "This directory is preselected in "Open..." and "New | Project..." dialogs." 안내.
- Files 묶음: Move files to the bin instead of deleting permanently(켬), 한 줄에 Save files if the IDE is idle for(끔)와 15(비활성), seconds, Save files when switching to a different application or a built-in terminal(켬), Back up files before saving(켬), "Sync external changes:" 아래 들여 쓴 When switching to the IDE window or opening an editor tab(켬)과 Periodically when the IDE is inactive (experimental)(켬), 맨 아래 "Autosave cannot be disabled completely. How it works" 안내.

## 0.225.0까지

Rocketbrain의 System Settings에는 Project 묶음의 Reopen projects on startup, Open project in(아래로 펼치는 목록), Java 모드의 Default project directory만 있었고, 원본에 없는 안내문이 페이지 아래에 있었다. 맨 위 두 줄과 Files 묶음이 없었다.

## 바꾼 것

- 두 모드 모두 원본 순서대로 맨 위 두 줄, Project 묶음, Files 묶음을 보인다. 안내문은 없앴다.
- 라디오 단추 두 줄은 원본처럼 이름과 같은 줄에 단추가 놓인다. "Sync external changes:"는 이름만 있는 줄이고 아래 두 줄은 들여 쓴다. Save files if the IDE is idle for와 초 입력란, seconds는 한 줄이다.
- 동작하는 줄:
  - Confirm before exiting the IDE: Code OSS `window.confirmBeforeClose`. 끄면 `never`, 켜면 Code OSS 기본값 `keyboardOnly`가 쓰인다.
  - Reopen projects on startup, Open project in: 이전과 같은 설정이다. Open project in은 라디오 단추가 됐다.
  - Default project directory: Java 모드는 이전과 같다. DataGrip 모드는 Rocketbrain에 기본 프로젝트 폴더가 없어 빈 값으로 비활성이다.
  - Move files to the bin instead of deleting permanently: Code OSS `files.enableTrash`.
  - Save files when switching to a different application or a built-in terminal: Code OSS `files.autoSave`. 켜면 `onWindowChange`, 끄면 `off`다. 원본처럼 켜진 것이 기본값이다.
- Rocketbrain에 해당 동작이 없는 줄(tool window 닫을 때 실행 중 프로세스, 유휴 저장과 초, 저장 전 백업, 외부 변경 동기화 두 줄)은 원본 값으로 비활성이다.

## 시험

- `test/desktop-workbench-settings-form.test.js`: 줄 이름과 순서, Project와 Files 묶음, 안내문과 Settings for 줄이 없음, 라디오 단추가 이름 줄에 놓임, 비활성 줄의 원본 값, 유휴 저장 줄 묶음, 들여 쓴 줄, Default project directory 안내, Apply 때 쓰는 값(`files.autoSave` `off`, `files.enableTrash` false, `window.confirmBeforeClose` `never`).
- `test/desktop-workbench.test.js`: 기존 System Settings 시험의 묶음 목록을 Project, Files로 고쳤고, DataGrip 모드의 Default project directory가 빈 값으로 비활성임을 본다.
- `test/desktop-extension-profile.test.js`: `files.autoSave` 기본값 `onWindowChange`.

## 남은 차이

- Confirm before exiting the IDE를 켠 상태는 Code OSS 기본 동작이라 키보드로 창을 닫을 때(Alt+F4) 묻는다. 원본은 마지막 창을 닫아 IDE를 끝낼 때마다 묻는다.
- 자동 저장은 다른 앱으로 옮길 때 일어나고, 같은 창의 Terminal로 옮길 때는 일어나지 않는다.
- Default project directory 입력란 안의 폴더 단추 대신 Browse… 단추가 입력란 옆에 있다(Java 모드).
- 페이지 맨 아래 "Autosave cannot be disabled completely. How it works" 안내와 링크가 없다.
