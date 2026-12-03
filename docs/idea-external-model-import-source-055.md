# 기존 프로젝트의 외부 모델 가져오기 소스 연결

2026-12-04. 기준은 `IDEA-WF-MODEL-IMPORT-001`, `IDEA-WF-VCS-CLONE-001`, `P0-SCREEN-026/029`다. 원본 IntelliJ의 공개 화면·공식 흐름을 요구사항으로 삼고 Rocketbrain의 독립 소스 경로를 연결했다. 이 기록은 원본 또는 Rocketbrain 설치본의 동일 조건 입력 결과가 아니다.

## 변경한 흐름

- File > New > Project from Existing Sources에서 Maven, Gradle, Eclipse 외부 모델을 고르면 선택이 안내 문구로 끝나지 않고 기존의 프로젝트 신뢰, 창 선택, Java 가져오기 검토, JDT 동기화로 이어진다. Maven·Gradle 선택 화면의 진행 버튼은 `Create`, Eclipse는 `Next`로 표시한다.
- 폴더에 여러 모델이 있어도 선택한 파일·모델·내용 해시와 검토 ID를 가져오기 전 재확인한다. 새 창을 열면 그 선택을 보존하고, 새 창의 JDT 동기화가 끝나기 전에는 `opened` 상태만 돌려준다. 동기화 결과의 프로젝트 구성 요소와 소스 루트를 확인한 경우에만 `imported`를 돌려준다.
- Clone에서 Java 프로젝트를 연 경우에는 보류 중인 가져오기 기록에 Clone 유입을 남긴다. 새 창의 Java Projects 트리에서 진행·신뢰·설정·재시도 상태를 구별하며, 동기화 실패는 `retry-required`로 유지한다.

## 소스 검증

- `src/java/project-import.test.js`: 60/60 통과. Maven·Gradle·Eclipse 선택, Maven/Gradle 복수 후보에서 Gradle 지정, 변경된 설명자와 취소, 새 창의 Clone 유입 및 실패 후 재시도 상태를 검사했다.
- `test/git-clone-vscode.test.js`: 17/17 통과. Clone→Java Open 인계에 Clone 유입이 포함되고 폴더 열기와 가져오기 완료 상태가 구분된다.
- `test/java-workbench.test.js`: 28/28 통과. 저장된 Clone 유입의 Java Projects 설정·재시도 상태가 표시되고, 실패를 성공으로 바꾸지 않는다.
- `test/desktop-workbench.test.js`의 기존 소스 분기 대화창 집중 시험 통과. 확장 번들 `node scripts/build.js` 통과.

Eclipse는 JDT의 프로젝트 nature 확인 경로에 연결되었지만 이 변경에서 실제 Eclipse 프로젝트의 설치본 결과를 확인하지 않았다. Maven·Gradle도 원본 IntelliJ와 Rocketbrain의 같은 입력·화면·결과를 연속 대조하지 않았다. 기존 소스 마법사의 라이브러리·모듈 병합/분리, SDK 추가, 프레임워크 선택과 Clone에서 Ctrl+클릭까지의 설치본 완주는 별도 검수 대상이다. 선택 화면의 동일 조건 완료는 **0/315**, 공급자 연결은 **0/357**을 유지한다.
