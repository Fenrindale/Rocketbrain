# 콘솔의 줄 접기와 Console 설정 (0.498.0)

R029, R116. IntelliJ IDEA 2026.3과 DataGrip 2026.3의 콘솔은 읽는 사람의 코드가 아닌 줄을 접어 둔다. 이 문서는 우리 콘솔이 같은 일을 어떻게 하는지 적는다.

## 원본의 규칙

원본에 직접 물어 확인했다. 물은 글은 모두 우리가 지은 것이다. 임의로 만든 글 120개(글마다 약 120줄)에서 원본과 우리 규칙이 만든 접힘이 하나도 다르지 않았다. 평소 목록은 프레임 한 줄씩 3,771개로 견주었고 67개가 달랐다. 원본과 우리의 테스트 실행 도구가 서로 다른 줄, 그리고 우리가 일부러 지은 `jdk.internalx`뿐이다.

두 가지 접힘이 있고, 처음에는 모두 닫혀 있다.

**안쪽 줄(internal lines).** `Fold console lines that contain:` 목록의 글이 들어 있고 `Exceptions:` 목록의 글은 들어 있지 않은 줄이다.

- 이어진 안쪽 줄은 함께 접혀서 바로 앞 줄의 끝에 ` <3 internal lines>`로 선다. 한 줄이면 ` <1 internal line>`이다. 앞 줄이 없으면(글의 맨 처음) 따로 한 줄을 쓴다.
- 스택 추적이 아닌 줄도 접힌다. 대소문자를 가린다.
- 클래스 앞에 모듈이나 클래스 로더의 이름이 한 번 붙어 있으면(`java.base/`, `app//`) 그 이름이 있는 줄과 없는 줄을 모두 견준다. 괄호 안이 `파일:줄`, `Native Method`, `Unknown Source`일 때만 그렇다.
- 아직 끝나지 않은 마지막 줄은 접히지 않는다. 줄의 길이에는 한계가 없다. 아주 긴 줄의 끝에 있는 글도 견준다.

**스택 추적의 나머지(frames).** `Fold stack trace longer than 8 lines`이다.

- 탭 하나 뒤에 `at `이 오는 줄과 탭 하나 뒤의 `... 숫자 more`를 센다. 안쪽 줄도 센다. 다른 줄이 하나라도 끼면(`Caused by:`, 빈 줄) 처음부터 다시 센다. 탭이 둘인 `Suppressed` 아래의 줄이나 빈칸으로 시작하는 줄은 세지 않는다.
- 9번째 줄부터 끝까지가 한 줄에 `<5 folded frames>`로 접힌다. 1,000이 넘는 수는 두 접힘 모두 `<1,234 folded frames>`처럼 쉼표를 넣어 쓴다.
- 이 구역의 처음과 끝에서 안쪽 줄의 이어짐이 끊긴다. 구역을 열면 그 안의 안쪽 줄은 아직 접혀 있다. 구역이 모두 안쪽 줄이면 접힘은 하나뿐이다.

DataGrip에는 스택 추적 행이 없고, 두 목록이 비어 있다.

## 만든 것

- `rocketbrainConsoleFolds.ts`: 규칙, 평소 목록, 설정 열 개의 이름. 페이지를 건드리지 않는다.
- `rocketbrainDebugConsole.ts`: 실행, 디버거, 서비스, 테스트의 콘솔이 모두 이 콘솔이라 같은 규칙으로 접는다.
  - 접힌 줄은 페이지에 숨은 채로 남는다. 그래서 링크, 색, 자동 줄 바꿈, Scroll to End, 입력이 그대로 움직인다.
  - 표시를 누르면 열린다. 왼쪽 여백의 화살표로도 열고, 연 것은 같은 자리의 화살표로 다시 닫는다.
  - 복사하면 접힌 줄 전체와 명령줄 전체가 들어가고, 표시 글과 Create breakpoint 단추는 들어가지 않는다. 메뉴의 Copy, Compare with Clipboard, Create Scratch File, Search with Google도 같은 글을 쓴다.
  - Up/Down the Stack Trace는 접혀서 보이지 않는 링크를 건너뛴다.
  - 위쪽의 접힘을 열면 새 글이 와도 그 자리를 지킨다. Scroll to End를 누르면 다시 끝을 따라간다.
  - Up/Down the Stack Trace는 접힘을 닫은 뒤에도 그 자리에서 다음 링크로 간다. 처음으로 돌아가지 않는다.
  - 접힘을 열면 닫는 화살표는 열린 줄 가운데 보이는 첫 줄에 선다.
  - `\r`로 같은 줄을 다시 쓰는 진행 표시(`10%`, `20%`)는 한 줄에서 바뀐다. 두 조각으로 나뉘어 온 `\r\n`도 줄 바꿈 하나이고, 두 조각으로 잘린 색 코드도 글로 새어 나오지 않는다.
  - 콘솔에 담기지 않을 만큼 긴 글이 한꺼번에 오면 끝부분을 남기고, 남은 글을 처음부터 있던 글처럼 접는다. 원본도 그렇다.
  - 스택 추적의 링크는 한글 이름의 클래스와 메서드, Kotlin의 빈칸이 있는 메서드 이름에서도 선다.
  - 규칙이 바뀌면 이미 있는 글도 새로 접힌다. 규칙과 상관없는 설정이 바뀌면 열어 둔 접힘은 열린 채로 있다.
- 콘솔 메뉴의 **Fold Lines Like This**: 고른 글(한 줄 안), 없으면 포인터 아래 줄의 글을 창에 넣어 보여 주고, OK를 누르면 그 모드의 목록에 더한다. 여러 줄을 골랐거나 빈 줄이면 꺼져 있다.
- **Settings > Editor > General > Console** (DataGrip은 Output Console)의 행들:

| 행 | 설정 | 하는 일 |
| --- | --- | --- |
| Console commands history size | `rocketbrain.editor.consoleHistorySize` (300) | 쿼리 기록이 남기는 문장 수. 전에는 언제나 100이었다. 1 MiB와 30일의 한계는 그대로다. |
| Override console cycle buffer size | `consoleOverrideBuffer`, `consoleBufferSize` (1024 KB) | 콘솔이 남기는 글자 수. 넘치면 가장 오래된 줄부터 사라진다. |
| Default Encoding | `consoleEncoding` (`system` = UTF-8) | 우리가 시작하는 프로그램이 콘솔에 쓰고 읽는 인코딩. |
| Fold console lines that contain | `consoleFoldLines`, DataGrip은 `outputConsoleFoldLines` | 안쪽 줄의 목록 |
| Exceptions | `consoleFoldExceptions`, DataGrip은 `outputConsoleFoldExceptions` | 접지 않을 줄의 목록 |
| Fold stack trace longer than … lines | `consoleFoldStackTraces`, `consoleStackTraceLines` (켜짐, 8) | 스택 추적의 나머지 |

두 목록에는 Add, Remove, Edit가 있다. 설정은 모두 application 범위라서 작업 폴더가 바꿀 수 없다.

- `src/java/console-encoding.js`: Java의 이름으로 된 인코딩을 읽고 쓴다. 프로그램에 입력한 글도 그 인코딩으로 간다. `x-windows-949`는 TextDecoder가 한글 2,350자만 읽으므로 표를 직접 만든다. JDK 25와 글자 하나하나를 견주어 `x-windows-949`의 17,236자가 양쪽 모두 같았다.

## 속도

10만 줄을 1,000줄씩 넣은 시간이다(머리 없는 브라우저, 다른 일이 함께 도는 PC). 접기 전의 콘솔은 줄 10,000개까지만 남겼다.

| 글 | 전 | 후, 규칙 없음 | 후, 평소 규칙 |
| --- | --- | --- | --- |
| 로그 | 2.4초 | 2.9초 | 2.9초 |
| 스택 추적 | 5.0초 | 4.6초 | 3.9초 |
| 짧은 줄 | 2.3초 | 2.0초 | 2.2초 |
| 한 줄씩 | 8.5초 | 8.2초 | 6.8초 |

디버거의 콘솔은 새 글이 올 때마다 지나간 글을 모두 다시 읽지 않는다. 실제 JVM이 20,000줄을 한꺼번에 쓰는 것과 60,000줄을 흉내 낸 것에서 빠진 줄이 없었다.

줄 100,000개를 모두 남겨도 시간이 늘지 않아 줄의 한계를 100,000으로 올렸다. 평소에는 1024 KB가 먼저 찬다.

## 우리가 정한 것

- 평소 목록의 글은 우리가 썼다. 원본이 무엇을 접고 무엇을 두는지만 물어 확인했고, 원본의 목록 파일은 열지 않았다. 원본이 자기 실행 도구의 줄을 접는 자리에는 우리 실행 도구의 줄(`rocketbrain.testing.`, `org.eclipse.jdt.internal.junit`)이 있다.
- 왼쪽 화살표로 다시 닫는 방법과, 한 줄에서 두 접힘이 시작하면 화살표가 둘 다 닫는 것.
- Fold Lines Like This 창의 글과 크기, 창에 미리 들어가는 글.
- 목록의 Add와 Edit는 다른 설정 목록처럼 목록 안의 줄에서 고친다.
- `\r`로 끝난 글(`10%\r`)은 다음 글이 올 때까지 보인다. 다음 글이 그 자리에 쓰인다.
- 명령줄은 스스로 접히므로 목록과 견주지 않는다.
- 인코딩은 여기서 읽고 쓸 수 있고 Java가 `System.out`에 실제로 쓰는 것만 보여 준다. JDK 25는 EUC-KR, EUC-JP, Big5, GB2312와 몇 가지를 `stdout.encoding`으로 받으면 말없이 UTF-8로 쓴다. 한국어, 일본어, 번체 중국어에는 `x-windows-949`, `windows-31j`, `x-windows-950`이 있다. IBM437, IBM850 같은 옛 DOS 인코딩은 읽는 도구가 없어서 뺐다.
- npm과 그 스크립트는 설정과 상관없이 UTF-8이다. Node.js가 언제나 UTF-8로 쓰기 때문이다.
- DataGrip에서는 우리가 시작하는 프로그램이 없으므로 Default Encoding이 꺼진 채로 있다.
- 숫자의 범위: 기록 1–10,000, 버퍼 1–102,400 KB, 스택 추적 0–100,000줄.

## 남은 것

- 붙여 넣은 글에 스택 추적의 줄만 있고 앞뒤에 아무 글도 없을 때 원본은 모든 줄을 접는다. 우리는 아홉째 줄부터 접는다. `loader/mod@1/`처럼 드문 모듈 이름이 붙은 줄도 다르게 접힐 수 있다.
- 실제 앱 창에서 아직 눌러 보지 않았다. 머리 없는 브라우저와 실제 Java 프로그램으로만 시험했다.
- 원본에서 볼 것: 콘솔 여백의 화살표, 접기 단축키, Fold Lines Like This 창과 목록의 Add/Edit 창, `<N folded frames>` 줄의 모습, DataGrip의 Output 창이 목록을 따르는지.
- DataGrip 모드의 Output 창(웹뷰)은 아직 접지 않는다. Database Script의 실행 콘솔은 접는다.
- 테스트를 실행하는 JVM은 우리 테스트 도구가 언제나 UTF-8로 시작한다. Default Encoding은 여기에 닿지 않는다.
- 다른 운영 체제의 JDK는 `System.out`에 쓸 수 있는 인코딩이 다르다. Windows의 JDK 25로만 확인했다.
