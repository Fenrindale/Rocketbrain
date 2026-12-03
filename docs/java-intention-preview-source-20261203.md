# Java Alt+Enter 미리보기 소스 작업 (0.49 후보)

## 근거와 범위

[IntelliJ IDEA 2026.3의 Intention actions 문서](https://www.jetbrains.com/help/idea/intention-actions.html)는 Alt+Enter 목록의 선택 항목에 미리보기가 자동으로 나타나고, Ctrl+Q가 이를 숨기거나 다시 표시한다고 설명한다. 미리보기를 만들 수 없으면 설명을 표시하며, 설정에서 자동 미리보기를 끌 수 있다. 이는 요구사항 근거다. 원본 프로그램의 구현 코드·자산은 읽지 않았다.

기존 Rocketbrain의 Java Alt+Enter는 Code OSS 코드 동작 목록을 열었다. 목록에서 Ctrl+Q는 편집 내용이 있는 항목만 `previewSelectedCodeAction`으로 전달했다. [Code OSS의 액션 적용 경로](https://github.com/microsoft/vscode/blob/e646868227c3e3a9e3f24277c8c7220be42c0be7/src/vs/editor/contrib/codeAction/browser/codeAction.ts)는 편집 미리보기 후 명령도 실행할 수 있으므로, 명령형 항목을 Ctrl+Q로 전달하는 것은 안전하지 않다. 자동으로 나타나는 별도 내용 패널도 없었다.

이 후보에서는 Code OSS의 `IActionWidgetService.show`와 `ActionList`의 기존 `persistentHover`를 Java 코드 동작 목록에 연결했다. Code OSS가 최초 포커스의 hover를 억제하는 지점은 이 목록에만 적용되는 옵션으로 바꿔, Alt+Enter 직후 첫 항목의 패널도 열린다. 선택 항목의 현재 파일 텍스트 편집을 읽어 편집 전후를 최대 3건까지 보여준다. 수정 정보가 늦게 해석되는 코드 동작은 제공자의 `resolveCodeAction` 결과를 기다려 패널을 갱신하며, 포커스 이동·닫기 때 이전 요청을 취소한다. 명령만 있거나 다른 파일의 수정만 있는 항목은 미리보기 불가를 표시한다. Ctrl+Q는 목록을 닫거나 코드를 적용하지 않고 이 패널의 표시만 전환한다. Enter·Escape의 기존 Code OSS 적용·취소 경로는 그대로 사용한다.

## 확인한 결과

- `node --test --test-reporter=dot test/desktop-workbench.test.js`: 통과. 소스 패치 테스트는 최초 포커스가 Java 의도 목록에만 hover를 열도록 제한하는 변환을 확인했다. DOM 테스트는 목록의 패널 구성, 편집 전후 텍스트, 명령형 항목 표시, Ctrl+Q의 비실행 전환, 늦게 끝난 해석 요청의 취소를 확인한다.
- 고정된 Code OSS 1.143.1 커밋의 별도 소스 사본에 패치를 실제 적용했다. 최초 포커스 메서드가 `listWidget.ts`가 아닌 `actionList.ts`에 있는 것을 확인하고 패치 대상과 원본 SHA-256 검증을 바로잡았다. 수정된 TypeScript 파일 13개는 실험적 데코레이터 설정으로 변환됐고, 고정 VSCodium 번들 사본의 패치와 JS 구문 검사도 통과했다. Code OSS 전체 타입 검사는 수행하지 않았다.
- `node scripts/build.js`: 통과.
- `node scripts/package.js`: 별도 작업 폴더에서 VSIX 생성과 파일·CRC 검증 통과. 0.49 최종 후보는 아니다.
- `git diff --check`: 통과.

## 남은 차이

이 패널은 현재 열린 Java 파일에서 이미 알려진 텍스트 편집만 보여 준다. 다른 파일·파일 생성/삭제·사용자 정의 편집의 전체 미리보기, 여러 편집을 합친 최종 파일 내용, 원본의 의도 설명, 자동 미리보기 설정은 아직 없다. `resolveCodeAction`이 편집을 주지 않는 항목은 안내문만 나온다. 원본과 설치본의 팝업 배치·크기·포커스·취소 결과는 같은 프로젝트에서 직접 비교하지 못했다. Windows 잠금 해제 알림 전까지 설치본 입력은 수행하지 않았으며, 이 후보를 UI 동등성 완료로 표시하지 않는다.
