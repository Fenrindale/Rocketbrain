# 0.544.0 설치본에 든 Lombok과 JetBrains Mono

IntelliJ IDEA는 Lombok을 스스로 이해하고, 두 원본 모두 편집기 글꼴 JetBrains Mono를 함께 가지고 온다. 이제 Rocketbrain도 둘을 따로 받거나 설치하지 않아도 된다.

## Lombok

- 설치본의 Java 엔진 폴더에 Lombok 1.18.48이 들어 있다. Lombok을 쓰는 프로젝트를 열면 엔진이 이것을 불러와 getter, setter, builder, `log`를 안다. [0.497.0에서 만든 동작](desktop-04970-lombok.md)이 이제 설정 없이 일어난다.
- **Inspect Code**와 편집기의 실시간 검사도 같은 Lombok을 쓴다. 전에는 프로젝트의 jar를 써서, 옛 판이면 새 컴파일러에서 검사가 오류로 끝날 수 있었다.
- 프로젝트의 Lombok은 바뀌지 않는다. Maven과 Gradle로 빌드할 때는 전처럼 프로젝트가 정한 판을 쓴다.
- 엔진은 설치 폴더의 jar를 바로 물지 않고 홈의 `.rocketbrain-desktop`에 둔 복사본을 쓴다. 그래서 업데이트가 막히지 않는다.
- `rocketbrain.java.annotationProcessing.lombokJar`에 적은 jar가 있으면 그것을 먼저 쓴다. `rocketbrain.java.annotationProcessing.lombok`이 `off`이면 엔진은 Lombok 없이 돌고, 검사는 전처럼 프로젝트의 jar를 쓴다.

### 쓰지 않는 필드와 클래스

Lombok이 만드는 메서드도 필드를 읽고 쓴다. 검사는 IntelliJ IDEA 2026.3에서 확인한 대로 센다.

| 어노테이션 | 필드에 하는 일 |
|---|---|
| `@Getter`, `@ToString`, `@EqualsAndHashCode`, `@Delegate` | 읽기 |
| `@Setter`, 생성자를 만드는 어노테이션 | 쓰기 |
| `@Data`, `@Value`, `@Builder`, `@With` | 읽기와 쓰기 |

- 읽기만 있는 필드에는 "assigned", 쓰기만 있는 필드에는 "accessed" 쪽 표시가 남는다. 둘 다 있으면 표시가 없다.
- 만든 메서드가 쓰는 필드에는 "May be final"을, 읽는 필드에는 "Can be local"을 띄우지 않는다.
- 클래스와 메서드는 Lombok 어노테이션이 붙었다는 것만으로 쓰인 것이 되지 않는다. 전에는 `@Getter`나 `@Data`가 붙은 클래스가 아무도 쓰지 않아도 표시되지 않았다.

## 편집기 글꼴

- 편집기의 처음 글꼴은 JetBrains Mono 2.304, 크기 13, 줄 높이 1.2다. 줄 간격이 원본과 같은 22px이 된다. 0.543.0까지는 Consolas 14였다.
- 터미널도 같은 글꼴과 크기 13을 쓰고, 줄 간격은 17px이다. 원본의 18px보다 1px 좁다.
- 표와 문서처럼 창 안에 따로 그려지는 화면, 떼어 낸 편집기 창, 인쇄에도 같은 글꼴이 나온다.
- 글꼴은 앱 안에만 있다. Windows에 설치하지 않으므로 다른 프로그램의 글꼴 목록에는 나오지 않는다.
- 직접 정한 글꼴, 크기, 줄 높이는 그대로 남는다.

## Settings > Editor > Font

- 글꼴 목록에 JetBrains Mono가 언제나 있다. **Typography Settings**에서 이 글꼴의 문자 변형 26개를 고를 수 있다.
- **Line height**는 이제 원본처럼 글꼴이 스스로 갖는 줄 높이의 배수다. 전에는 글꼴 크기의 배수여서, 같은 1.2라도 원본보다 줄이 좁았다. 저장된 줄 높이는 바뀌지 않지만 보이는 숫자는 달라질 수 있다.
- 글꼴이나 크기를 바꾸면 배수는 그대로 있고 줄 높이가 따라 바뀐다.
- **Color Scheme**의 두 글꼴 페이지도 같은 숫자를 보여 준다.

## 라이선스

- Lombok은 MIT 라이선스다. 라이선스 글은 설치 폴더의 `java-engine/lombok/LICENSE`에 있다.
- JetBrains Mono는 SIL Open Font License 1.1을 따른다. 글은 `THIRD-PARTY-LICENSES.txt`에 있다.
- 둘 다 고치지 않은 원래 파일이고, 빌드할 때 SHA-256을 확인한다.

## 남은 차이

- 함께 든 글꼴의 굵기는 Regular와 Bold, 그리고 각각의 기울임이다. 원본은 여덟 굵기를 고를 수 있다. 컴퓨터에 JetBrains Mono 전체가 설치되어 있으면 나머지 굵기도 쓸 수 있다.
- 원본이 함께 가진 Fira Code와 Source Code Pro 같은 다른 글꼴은 들어 있지 않다.
- 표 같은 화면에서는 기울임 글자를 Regular와 Bold에서 만들어 그린다.

## 설치본 확인

이 버전은 0.547.0과 함께 묶어 공개한다. [Windows x64 빌드 52752261277](https://github.com/Fenrindale/Rocketbrain/actions/runs/52752261277)의 격리 설치본에서 **13건**을 확인했다. 편집기와 터미널의 글꼴·크기·줄 간격, 네 가지 글꼴 모양, Lombok이 만든 getter와 builder를 쓰는 코드에 오류가 없는 것, 편집기 검사가 함께 든 Lombok을 쓰는 것을 검사했다.
