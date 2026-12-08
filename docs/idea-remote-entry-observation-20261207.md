# IntelliJ IDEA 2026.3 원격 연결 진입 관찰

2026-12-07 Windows 설치본을 Craft Anything CLI `--clean-room runtime-ui-read`와 정확한 창 입력 기록으로 관찰했다. 원본 실행 파일이나 내부 자산은 읽지 않았다. PNG·UI 기록은 공개 저장소에서 제외한 `research/captures/idea-remote-20261207/evidence`에 있다. 원본의 개인 최근 프로젝트 이름과 경로는 이 문서에 옮기지 않았다.

| 시작 화면과 입력 | 실제 화면 결과 | 비공개 기록 |
| --- | --- | --- |
| 열린 프로젝트의 File > 원격에 연결 | `원격에 연결` 모달이 열리고 SSH가 기본 선택됐다. | `03-hamburger`, `04-connect-remote` |
| 프로젝트 닫기 후 Home | 왼쪽 `프로젝트 및 파일`에 `열기`, `신규`, `저장소 복제`, `원격에 연결`이 세로로 있다. 중앙에 새 Markdown 파일·파일 열기·터미널, 하단에 플러그인·테마·키맵이 있다. | `10-close-project`, `11-home` |
| Home의 원격에 연결 | 같은 제목의 모달이 열리고 SSH 탭에 초점이 있다. | `12-home-connect` |

열린 프로젝트의 File 메뉴에서 `원격에 연결`은 `프로젝트 닫기` 바로 다음, `설정` 바로 앞에 있었다(`03-hamburger`). Rocketbrain 최종 0.153.0 설치본에서도 File 메뉴의 해당 항목과 대화창 열기를 직접 확인했다. 두 메뉴의 전체 항목 순서와 위치는 아직 쌍으로 수락하지 않았다.

초기 0.153.0 격리 설치본에서 Home의 `Connect to Remote`를 직접 눌러 SSH 첫 화면이 열리고 `Close`로 Home에 돌아오는 것을 확인했다. 비공개 입력·화면 기록은 `research/captures/paired/rb-01530-remote-home`과 `rb-01530-remote-close`에 있다. 이 설치본의 모달 높이와 하단 설명 문단이 원본과 달라 후속 소스에서 수정했다. 최종 설치본의 Home 버튼도 직접 눌렀고 736×672픽셀 SSH 첫 화면과 닫기를 확인했다(`rb-01530-final-remote-home`, `rb-01530-final-remote-close`). 열린 Java 프로젝트의 File 메뉴에서 `Connect to Remote`를 직접 눌러 동일한 첫 화면을 확인했다(`rb-01530-final-file-menu`, `rb-01530-final-file-remote`). 그 창의 WSL·Dev Container·링크 탭도 직접 눌러 첫 화면을 기록했다(`rb-01530-final-remote-wsl`, `rb-01530-final-remote-devcontainer`, `rb-01530-final-remote-link`).

모달 상단 탭은 왼쪽부터 `SSH`, `WSL`, `Dev Container`, `링크`다. SSH 기본 화면에는 `원격 프로젝트에 연결`, `1/2스텝`, `user@host, 호스트 혹은 SSH 명령줄을 입력하세요` 안내, 입력 콤보 박스, `연결`, `닫기`가 보였다. WSL은 Linux 배포판의 기본 열기 동작 안내, `최근 WSL 프로젝트` 영역과 `새 프로젝트`, `열기`를 보였다. Dev Container는 베타 안내, 개발 컨테이너 목록 영역, `새 개발 컨테이너`, `열기`를 보였다. 링크는 실행 중인 IDE 백엔드에 HTTP 또는 Gateway 링크로 접속한다는 안내, URL 입력, `연결`을 보였다. 기록은 각각 `04-connect-remote`, `05-wsl-tab`, `06-devcontainer-tab`, `07-link-tab`이다.

원본 SSH 탭에 연결할 수 없는 시험 호스트를 입력하고 `연결`을 누르면 같은 모달 안에 연결 거부 오류, 네트워크 상태 안내와 로그 수집 링크가 나타났고 입력값은 유지됐다. 비공개 기록은 `ssh-loopback-after-connect`다. 0.153.0 설치본의 오류 흐름은 검증하지 않았다. 원본 Home의 프로젝트 목록과 중앙 영역 사이 경계는 1456×908 창과 1936×1048 창에서 모두 왼쪽 약 680픽셀이었다. 0.153.0 설치본의 왼쪽 영역은 1456픽셀 창에서 약 467픽셀이어서 이 배치는 일치하지 않는다.

0.154.0 격리 설치본에서 Home `Connect to Remote`를 눌러 SSH 창을 열고 합성 로컬 호스트를 입력한 뒤 연결을 눌렀다. 호스트 콤보는 한 테두리로 보였고 연결 거부 오류가 같은 모달의 붉은 패널에 표시됐으며 입력이 유지됐다. 비공개 기록은 `rb-01540-remote-home`, `rb-01540-ssh-localhost-entry`, `rb-01540-ssh-localhost-connect`다. 원본과 설치본에서 사용한 시험 문자열이 달라 이 결과를 동일 입력 쌍 검증으로 수락하지 않는다.

탭의 나머지 입력 검증, 목록 로드 결과, 인증·호스트 연결, 두 번째 단계, 성공·취소 뒤의 상태는 이번 관찰에 포함되지 않았다. Home 첫 화면과 설치본의 네 탭 첫 화면은 열어 봤지만 같은 조건의 전체 입력·결과 대조가 없어 동등성은 수락하지 않는다.
