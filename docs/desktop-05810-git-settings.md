# 0.581.0 Git 설정

`Settings > Version Control > Git`의 선택이 실제로 동작한다. 이름, 순서, 자리, 처음 값은 IntelliJ IDEA와 DataGrip 2026.3을 따른다. `Version Control > Confirmation`의 몇 줄도 함께 동작한다.

## 어떤 Git을 쓰나

- **Path to Git executable**을 비우면 PATH의 Git을 쓰고, 찾은 자리를 칸에 흐리게 보인다. **Test**는 적은 Git을 실행해 버전을 보인다.
- **Set this path only for the current project**를 켜면 이 프로젝트만 그 Git을 쓴다. 값은 프로젝트 폴더가 아니라 앱에 저장한다. 받아 온 프로젝트가 실행할 프로그램을 정하지 못하게 하려는 것이다.
- Git 창, 커밋, 변경 목록, 코드 검사, 저장소 찾기와 편집기의 줄 표시가 모두 이 Git을 쓴다. WSL 안의 Git은 전처럼 복제할 때만 쓴다.

## 커밋

| 선택 | 하는 일 |
| --- | --- |
| Warn if CRLF line separators are about to be committed | CRLF가 그대로 들어갈 글 파일이 있으면 먼저 묻는다 |
| Warn when committing in detached HEAD or during rebase | 브랜치 없는 커밋과 rebase 중의 커밋을 알린다 |
| Warn when committing files larger than | 정한 크기를 넘는 파일을 알린다. Git LFS에 맡긴 파일은 세지 않는다 |
| Warn when committing files with names… | Windows에서 쓸 수 없는 이름을 알린다 |
| Add the 'cherry-picked from <hash>' suffix… | 보호 브랜치에 이미 푸시한 커밋을 체리픽하면 메시지에 원래 해시를 적는다 |

- CRLF 질문의 **Fix and Commit**은 `git config --global core.autocrlf true`를 실행하고 커밋한다. **Commit As Is**는 그대로 커밋한다. `.gitattributes`나 `core.autocrlf`가 줄바꿈을 이미 정한 파일은 묻지 않는다.
- 나머지는 커밋을 멈추고 메시지 아래와 알림에 까닭을 적는다. 단추가 **Commit Anyway**로 바뀌며, 다시 누르면 커밋한다. 고른 파일이나 메시지를 바꾸면 처음부터 다시 본다.
- **Configure GPG Key…**는 이 컴퓨터의 비밀 키를 보여 주고, 고른 키를 프로젝트의 Git 설정(`user.signingKey`, `commit.gpgSign`)에 바로 쓴다. SSH로 서명하는 저장소에서는 바꾸지 않는다.
- 커밋한 뒤에도 메시지가 남고, **Commit…**을 다시 부르면 전체가 선택된다. 전처럼 비우려면 `Version Control > Commit`의 **Clear initial commit message**를 켠다.

## 푸시

- 원격에 새 커밋이 있어 푸시가 거절되면 **Push Rejected**가 Merge와 Rebase 가운데 무엇으로 받을지 묻고, 받은 뒤 다시 푸시한다. 질문의 상자나 **Auto-update if push of the current branch was rejected**를 켜면 묻지 않는다.
- 받은 커밋은 알림의 링크로 연다. Git 창에 **Update Info** 탭이 생기고 받은 커밋만 나온다. `Update Project`도 같다.
- **Protected branches**에는 이름이나 정규식을 `;`로 나누어 적는다. 이 브랜치에는 Force Push를 할 수 없고, 원격 브랜치 메뉴의 Delete가 꺼진다.
- **Show Push dialog for Commit and Push**를 끄면 `Commit and Push…`가 창 없이 푸시한다. 그 아래를 켜면 보호 브랜치에서만 창이 나온다.

## 업데이트와 stash

- **Update method**는 `Update Project`와 거절된 푸시가 커밋을 받는 방법이다.
- **Clean working tree using**은 받거나 rebase하는 동안 고치던 것을 둘 자리다. 처음 값은 원본처럼 Shelve다. 끝나면 되돌리고, 맞지 않으면 Shelf 탭에 남기고 알린다.
- **Fetch tags**는 fetch가 가져올 태그를, **Show Diff compares a stashed file**은 stash한 파일을 디스크의 파일과 견줄지 그 부모 커밋과 견줄지 정한다.

## Confirmation

- **Update**, **Ask for confirmation to drop commits**, **When patch is created**, **Limit history to**가 동작한다.
- 전에 질문의 `Don't ask again`으로 고른 답은 이 설정으로 한 번 옮긴다.
- 기록 한도는 파일의 History 탭에만 듣는다. Log 탭은 스크롤하는 만큼 읽는다.

## 원본과 다른 것

- 자동 fetch는 Code OSS의 `git.autofetch`를 쓴다.
- 보호 브랜치의 Force Push는 창에서 꺼질 뿐 아니라 확장에서도 거절한다.
- 거절된 푸시는 다섯 번까지만 되풀이한다.

## 아직 되지 않는 것

보이지만 꺼져 있다.

- Git: ignored 디렉터리 자동 제외, `Enable staging area`, GitHub의 보호 규칙, `Filter "Update Project" information by paths`, `Check remote for incoming changes`, `Use credential helper`, `Combine stashes and shelves in one tab`
- Confirmation: 파일을 지울 때의 질문, 서버 충돌 검사, 최근 파일과 디렉터리의 강조, 공백만 바뀐 줄, `Restore workspace`

## 확인하지 못한 것

- 원본에서 rebase 중의 커밋 경고와 Windows에서 쓸 수 없는 이름의 경고 글
- 원본에서 Auto-update를 켰을 때, Push 창을 껐을 때, Fetch tags, 작업 트리 비우기, 기록 한도의 자세한 모습
- 저장소가 여럿인 프로젝트에서 원본이 GPG 키를 묻는 방법

## 설치본 확인

이 버전은 0.582.0과 함께 묶어 공개한다. [Windows x64 빌드 53116202415](https://github.com/Fenrindale/Rocketbrain/actions/runs/53116202415)의 격리 설치본과 이 컴퓨터의 Git에서 **20건**을 확인했다. Git 설정 페이지와 Apply, CRLF와 큰 파일을 커밋하기 전의 질문, 거절된 푸시를 Rebase로 다시 보내기, Update Info, 보호 브랜치의 Force Push, Confirmation을 검사했다. 전역 Git 설정을 바꾸는 `Fix and Commit`은 누르지 않았다.
