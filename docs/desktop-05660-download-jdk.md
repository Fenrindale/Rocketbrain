# 0.566.0 Download JDK의 버전·배포자·폴더 선택

IntelliJ IDEA 2026.3처럼 `Download JDK…`에서 Java 버전, 배포자, 넣을 폴더를 고른다. 지금까지는 Eclipse Temurin 25 하나를 정해진 폴더에 넣었고 창의 칸은 보기만 할 수 있었다. Java 파일 위의 `Setup SDK`, `Project Structure`의 SDK 목록과 `SDKs`의 `+`, `New Project`와 `New Module`의 `JDK:` 목록이 모두 같은 창을 연다.

## 창

| 칸 | 하는 일 |
| --- | --- |
| `Version:` | 지금 관리되는 Java 버전. 새것이 위에 있고 처음에 골라져 있다. Java 8은 `1.8`이다. |
| `Vendor:` | 그 버전을 내는 배포자와 그 배포자의 가장 새로운 판. 버전을 바꿔도 같은 배포자가 있으면 그대로 있다. |
| `Location:` | 넣을 폴더. 처음 값은 `~/.jdks/openjdk-27.0.1.1`처럼 이름과 버전으로 짓는다. 이미 있으면 뒤에 `-1`을 붙인다. 폴더 단추로 고르거나 직접 적는다. |
| `Archive size:` | 내려받을 크기 |

- 고른 폴더가 바로 JDK의 홈이다. 그 안에 폴더를 하나 더 만들지 않는다.
- 비어 있지 않은 폴더, 파일과 같은 이름, 드라이브가 없는 경로는 칸 아래에 이유를 보이고 내려받지 않는다.
- `Enter`는 `Download`, `Escape`는 `Cancel`이다. 고르는 칸에서는 `아래` 키나 `Space`로 목록을 연다.
- 목록을 읽지 못하면 이유와 `Try again`이 나온다.

## 내려받기

- 오른쪽 아래 알림에 받은 크기가 나오고 `Cancel`로 그만둘 수 있다. 그만두거나 실패하면 받던 것을 모두 지운다.
- 끝나면 SDK 목록에 들어간다. `Setup SDK`에서 받은 것은 바로 프로젝트의 JDK가 되고, `Project Structure`와 `New Project`에서 받은 것은 그 창에서 골라진다.
- 한 번에 하나만 받는다.
- 넣을 폴더의 이름에 Windows의 코드 페이지에 없는 글자가 있어도 압축이 풀린다. 영어 Windows의 한글 사용자 이름이 그런 경우다.

## 목록과 파일이 오는 곳

- 목록은 Foojay의 [Disco API](https://api.foojay.io/)에서 온다. 창을 열 때만 묻고 한 시간 동안 다시 묻지 않는다. 운영 체제와 프로세서의 종류 말고는 보내지 않는다.
- 파일은 배포자의 주소에서 HTTPS로 받는다. 배포자마다 정해 둔 주소가 아니면 받지 않는다.
- 배포자는 Oracle OpenJDK, Amazon Corretto, Azul Zulu, BellSoft Liberica, Eclipse Temurin, GraalVM Community Edition, IBM Semeru, Microsoft OpenJDK, SAP SapMachine이다.
- 체크섬이 맞아야 압축을 푼다. 목록에 체크섬이 없으면 배포자가 둔 것을 읽고, 그것도 없으면 받지 않는다. 대부분 SHA-256이고 BellSoft Liberica는 목록에 SHA-1만 있다.

## 원본과 다르거나 확인하지 못한 것

- 원본의 목록은 JetBrains가 만든 것이라 배포자의 이름과 차례, 버전의 수가 다를 수 있다.
- JetBrains Runtime, Oracle JDK, Oracle GraalVM은 넣지 않았다.
- WSL에 넣는 JDK는 고를 수 없다.
- 실제 JDK를 내려받아 보지는 않았다. 받기와 풀기는 배포자를 대신하는 서버와 이 PC의 JDK로 만든 압축 파일로 확인했다.
- 0.565.0까지 받은 Temurin 25는 그 자리에 있고 SDK 목록에도 그대로 나온다.

## 설치본 확인

이 버전은 0.567.0과 함께 묶어 공개한다. [Windows x64 빌드 52930517903](https://github.com/Fenrindale/Rocketbrain/actions/runs/52930517903)의 격리 설치본에서 **28건**을 확인했다. 목록은 실제 foojay에서 받았다. JDK 파일은 내려받지 않고, 이 PC의 JDK로 만든 압축 파일을 배포자 대신 돌려주어 받기, 체크섬, 풀기, SDK 목록에 넣기를 검사했다.
