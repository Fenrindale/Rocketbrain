# IDEA Project File Nesting 소스 계약 (0.133)

## 공개 기준

[IntelliJ IDEA 2026.3 File nesting rules](https://www.jetbrains.com/help/idea/2026.3/file-nesting-dialog.html)와 [Project tool window](https://www.jetbrains.com/help/idea/2026.3/project-tool-window.html)에 따르면 `Alt+1`의 Project Options → Appearance → File Nesting…에서 설정 대화상자를 연다. `Show files with the same names as nested`를 켜고 부모·자식 파일 suffix 규칙을 추가하거나 편집한 다음 OK를 누르면 같은 디렉터리의 파일만 시각적으로 묶인다. 파일 이동과 다단계 파일 중첩은 없고 wildcard는 받지 않는다.

원본 제품의 설치 파일·리소스는 읽지 않았다. Windows 잠금 해제 완료 통지 전이므로 원본 IntelliJ와 Rocketbrain 설치본에는 입력하지 않았다.

## Rocketbrain 구현 범위

| 입력·상태 | 결과 |
| --- | --- |
| Java 모드 Project 헤더 Options → Appearance → File Nesting… | Show files checkbox, 부모 suffix와 쉼표로 구분한 자식 suffix 편집, Add·Remove·OK·Cancel이 있는 대화상자를 연다. 기존 Project Options 선택 목록에서도 같은 대화상자로 이동한다. |
| OK | 최대 32개 규칙·규칙당 8개 자식 suffix·suffix 길이 64자를 검증한다. wildcard, 경로 구분자, 중복 suffix는 거부하며 순환 관계의 파일은 평면으로 표시한다. 현재 작업공간의 Project 상태에 저장하고 트리를 갱신한다. 저장 실패 시 직전 상태를 복원한다. |
| Cancel·Escape | 저장 명령을 보내지 않고 기존 규칙과 트리를 보존한다. |
| Project·Packages·Project Files·사용자 스코프의 동일 디렉터리 | 정확히 일치하는 파일 stem과 suffix를 한 수준으로 묶는다. 부모 파일과 자식 파일의 실제 URI·열기 명령·파일 시스템 위치는 유지한다. Select In과 Navigation Bar의 파일 찾기도 중첩된 자식을 찾는다. |

기본 규칙은 공식 문서의 `file.ts` 예에서 가져온 `.ts` → `.js`, `.js.map` 한 가지이며 기본 표시 옵션은 꺼져 있다. 원본의 실제 기본 규칙 목록과 기본 체크 상태는 설치본 관찰 전까지 알 수 없다.

## 경계

- Open Files 평면 목록과 JAR·라이브러리 가상 트리에는 이 규칙을 적용하지 않는다.
- 파일명 대소문자를 정확히 비교한다. 여러 규칙이 같은 자식을 가리키면 규칙 순서와 부모 이름 순서로 한 부모를 정하며, 순환 관계는 평면으로 남긴다. 이 충돌 우선순위는 원본 설치본과 대조하지 않았다.
- 저장 범위는 Rocketbrain 작업공간 상태다. IntelliJ의 설정 공유 범위·기본 규칙·대화상자 세부 배치와 Rocketbrain 설치본의 동일 입력 결과는 미확인이다. 소스 구현은 **bounded**, 화면 동등성은 **unknown**이다.

## 소스 검증

- `node --test test/project-file-nesting.test.js test/project-tree.test.js test/project-window.test.js`: 35/35 통과. 규칙 제한, 같은 디렉터리·한 수준 표시, 실제 URI 열기·찾기, 다른 보기, 저장·재시작·실패 복원.
- `node --test test/desktop-workbench.test.js`: 346/346 통과. 실제 Project 헤더 경로와 Cancel·OK 분리 포함.
- `node scripts/build.js`: 확장 빌드 통과.
