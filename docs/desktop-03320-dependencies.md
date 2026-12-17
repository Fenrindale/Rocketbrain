# Desktop 0.332.0 의존성 분석

Java 모드의 Code > Analyze Code에서 의존성을 다루는 네 줄을 만들었다. 결과는 새 Dependency Viewer와 Module Dependencies 창에 나온다.

## 원본 기록

IntelliJ IDEA 2026.3에서 창의 크기와 항목, 트리의 모양, 무엇을 사용으로 세는지, 오른쪽 클릭 메뉴를 적었다. 기록은 `_local/qa-0331/observed.md`에 있다. 시험 파일은 모두 직접 만든 것이다.

## 바뀐 것

| 자리 | 하는 일 |
| --- | --- |
| Code > Analyze Code > Dependencies… | 고른 파일이 무엇을 쓰는지 본다. 프로젝트, 모듈, 커밋하지 않은 파일, 파일이나 폴더, 정한 범위에서 고르고, 몇 단계까지 따라갈지도 정한다. |
| Code > Analyze Code > Backward Dependencies… | 고른 파일을 누가 쓰는지 정한 범위에서 찾는다. |
| Code > Analyze Code > Cyclic Dependencies… | 서로를 쓰는 패키지를 찾아 순환의 순서대로 보인다. |
| Code > Analyze Code > Module Dependencies… | 모듈이 쓰는 모듈, 모듈을 쓰는 모듈, 모듈의 순환을 오른쪽 창에 보인다. |
| 편집기와 프로젝트 트리의 Analyze | 같은 네 줄이 그 파일이나 폴더를 범위로 연다. |
| View > Tool Windows | Dependency Viewer와 Module Dependencies는 한 번 쓴 뒤부터 목록에 나온다. |

Dependency Viewer는 왼쪽에 분석한 파일, 오른쪽에 그 파일들이 쓰는 파일, 아래에 실제로 쓴 자리를 보인다. 라이브러리와 JDK의 클래스도 나온다. 패키지로 묶거나 폴더로 묶어 볼 수 있고, 패키지 펼치기, 파일과 모듈 보이기, 종류로 묶기를 켜고 끈다. Edit Rules에서 어떤 파일이 무엇을 쓰면 안 되는지 정하면 어긴 줄이 빨간색으로 보인다. Export to Text File은 결과를 XML로 저장한다.

무엇을 쓰는지는 프로젝트의 JDK에 든 자바 컴파일러가 읽는다. 저장하지 않은 글도 읽고, 오류가 있는 파일도 읽을 수 있는 데까지 읽는다.

Find 창도 바뀌었다.

- Find Usages의 결과가 파일 대신 클래스와 메서드로 묶인다. 이름 앞에 공개 범위를 나타내는 표시가 있다.
- 한 줄에 여러 번 쓴 것은 한 줄로 세고, 쓴 자리는 모두 굵게 보인다.
- 왼쪽 도구 줄에 읽기, 쓰기, 생성된 코드, import, 주석을 보이는 단추가 있다. 자리가 모자라면 나머지가 화살표 뒤로 접힌다.

## 스스로 정한 것

원본에서 보지 못했거나 눌러 보지 않아서 정한 동작이다.

- Mark Illegal은 고른 두 줄로 금지 규칙을 만들어 맨 앞에 둔다. 원본에서는 프로젝트 설정이 바뀌므로 누르지 않았다.
- 규칙은 프로젝트 설정의 `rocketbrain.java.dependencyRules`에 남는다.
- Add to scope와 Remove from scope는 파일을 더하거나 빼고 다시 분석한다.
- Flatten Modules를 끄면 이름의 앞부분이 같은 모듈이 함께 묶인다. 두 개 이상이 같을 때만 묶는다.
- 순환에서 파일을 고르면 그 파일이 다음 패키지를 쓴 자리만 나온다.
- Module Dependencies 창의 칸에는 고른 모듈의 이름이 나온다.
- `module-info.java`는 분석하지 않는다.

## 원본과 다른 점

- 원본은 모듈 전체를 종류로 묶지 않고 볼 때 트리 일부가 빠진다. 이 잘못은 따라 하지 않았다.
- 안내 문장은 Rocketbrain의 것이다.
- Local History와 Git, Analyze 메뉴 가운데 프로젝트 트리에서 꺼져 있는 줄은 여기서도 꺼져 있다. Git은 줄이 없다.
- 분석은 편집기의 색인이 아니라 컴파일러로 하므로 큰 프로젝트에서는 처음에 시간이 더 걸린다.
- Find Usages의 줄 앞에 읽기와 쓰기 아이콘이 없다.

## 시험

- `test/java-dependency-analysis.test.js`: 자바 컴파일러로 읽은 사용, 범위, 깊이, 순환, 모듈, 규칙, 내보내기.
- `test/desktop-dependency-window.test.js`: 트리의 모양, 두 창, 범위 창 네 개, 규칙 창, 메뉴.
- `test/desktop-find-window.test.js`, `test/find-in-files.test.js`: 클래스와 메서드 묶음, 새 단추.

## 설치본 결과

설치한 0.332.0(커밋 98d4d9ae)에서 시험용 프로젝트로 확인했다.

- 파일의 의존성을 분석했다. 전이 의존성 칸을 켜고도 실행해 보았다.
- 프로젝트 전체의 역방향 의존성에서 패키지를 고르면 그것을 쓰는 파일이 오른쪽에, 쓰는 줄이 아래에 미리보기와 함께 나온다. F4로 파일이 열린다. 다시 실행도 된다.
- 도구 모음의 Flatten Packages, Show Files, Show Modules, Flatten Modules, Group by Scope Type을 하나씩 눌렀다가 되돌렸다.
- 금지로 표시하면 행이 빨개지고 규칙이 규칙 창에 나온다. 규칙을 지우면 설정에서도 없어진다. 창보다 긴 규칙은 끝이 "…"로 줄어든다.
- 결과를 파일로 저장했다. 프로젝트 안의 경로는 `$PROJECT_DIR$`로 적힌다.
- 모듈의 순환 의존성과 Module Dependencies 창을 열어 보았다. 탭을 모두 닫으면 창도 닫힌다.
- 편집기의 오른쪽 클릭 메뉴에서도 네 가지 분석이 켜져 있다. 밝은 테마도 보았다.
- 주 메뉴의 켜진 행은 Java 404개(꺼짐 118), Database 247개(꺼짐 72)다. 841행 가운데 651행, 77.4%다.

이 설치본에서 눌러 보지 않은 것: 깊이 제한, 사용자 범위, Add to Scope와 Remove from Scope, Show Indirect Dependencies, Show Illegals Only. 시험으로만 확인했다.

시험을 한꺼번에 돌렸을 때 6,090개 가운데 5,569개가 통과하고 498개는 조건이 맞지 않아 건너뛰었다. 나머지 23개는 네 파일에 있고, PC가 바빠 시간을 넘긴 것이다. 네 파일을 따로 돌리면 81개 모두 통과한다.
