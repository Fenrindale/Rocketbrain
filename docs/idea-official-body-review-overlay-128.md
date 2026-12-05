# IntelliJ 공식 본문 검토 0.128

2026-12-05. [공식 주제 원장](idea-official-topic-census-20261205.md)의 1275개 중 기존 고유 본문 1145개와 겹치지 않는 **40개**를 검토했다. [항목별 기록](idea-official-body-review-addendum-128.json)은 공식 Markdown 본문 크기·SHA-256, 연결 요구사항과 화면 입력 단계를 보관한다. 누적 고유 검토는 **1185/1275**, 아직 검토 기록이 없는 주제는 **90개**다. 기존 요구사항 밖의 후보는 **1개**다.

| 공식 주제 | 연결 요구사항 | 다음에 대조할 입력 |
| --- | --- | --- |
| [Analysis](https://www.jetbrains.com/help/idea/2026.3/analysis.html) | IDEA-038, IDEA-087 | Use linked concrete analysis tool for same-input check. |
| [Markdown code style settings](https://www.jetbrains.com/help/idea/2026.3/code-style-markdown.html) | IDEA-010 | Compare settings tabs and formatted file. |
| [Tutorial: deploy your application to a minikube cluster](https://www.jetbrains.com/help/idea/2026.3/deploy-your-application-to-a-minikube-cluster.html) | IDEA-099, IDEA-100, IDEA-070 | Compare clone import, Gradle build, Dockerfile gutter and cluster connection. |
| [Deployment console](https://www.jetbrains.com/help/idea/2026.3/deployment-console.html) | IDEA-068 | Compare artifact list/icons, all four toolbar controls and run-config update setting. |
| [Deployment](https://www.jetbrains.com/help/idea/2026.3/deployment-starting-page.html) | IDEA-068, IDEA-100 | Compare concrete linked deployment action. |
| [Expose Class As Web Service dialog](https://www.jetbrains.com/help/idea/2026.3/expose-class-as-web-service-dialog.html) | IDEA-068 | Compare field defaults/validation and generated service descriptor. |
| [Generate Instance Document from Schema Dialog](https://www.jetbrains.com/help/idea/2026.3/generate-instance-document-from-schema-dialog.html) | IDEA-119, IDEA-014 | Compare dialog fields, validation and generated XML. |
| [Generating DTD](https://www.jetbrains.com/help/idea/2026.3/generating-dtd.html) | IDEA-119, IDEA-014 | Compare menu, conversion dialog and resulting file. |
| [Grammar](https://www.jetbrains.com/help/idea/2026.3/grammar.html) | IDEA-038, IDEA-114 | Compare settings, highlight/intention, exception list and result. |
| [Helm](https://www.jetbrains.com/help/idea/2026.3/helm.html) | IDEA-100, IDEA-114 | Compare Helm executable Test/Install, New chart, preview pane and dependency actions. |
| [IntelliJ IDEA tutorials](https://www.jetbrains.com/help/idea/2026.3/instance-tutorials.html) | IDEA-001 | Use concrete tutorial task to validate UI. |
| [Kubernetes](https://www.jetbrains.com/help/idea/2026.3/kubernetes.html) | IDEA-100, IDEA-114 | Compare Settings Test/Install, kubeconfig scope, resource editor and Services cluster. |
| [Language Services](https://www.jetbrains.com/help/idea/2026.3/language-services.html) | IDEA-106, IDEA-001 | Compare settings fields and diagnostic notification. |
| [Licensing and useful links](https://www.jetbrains.com/help/idea/2026.3/licensing-and-useful-links.html) | IDEA-001 | Verify license dialog in registration topic separately. |
| [Markdown language settings](https://www.jetbrains.com/help/idea/2026.3/markdown-reference.html) | IDEA-108 | Compare settings page and rendered preview. |
| [Markdown](https://www.jetbrains.com/help/idea/2026.3/markdown.html) | IDEA-108, IDEA-014 | Compare New menu, toolbar positions, link/image popup and preview. |
| [Monitor SOAP Messages dialog](https://www.jetbrains.com/help/idea/2026.3/monitor-soap-messages-dialog.html) | IDEA-068 | Compare dialog fields and trace list. |
| [New in IntelliJ IDEA 2026.3](https://www.jetbrains.com/help/idea/2026.3/new-in-this-release.html) | IDEA-001 | Do not infer installed UI behavior from release list alone. |
| [OpenTofu](https://www.jetbrains.com/help/idea/2026.3/opentofu.html) | IDEA-114 | Compare executable picker and validation. |
| [Natural languages](https://www.jetbrains.com/help/idea/2026.3/proofreading.html) | IDEA-038, IDEA-114 | Compare language list, scope and editor warnings. |
| [Referencing XML schemas and DTDs](https://www.jetbrains.com/help/idea/2026.3/referencing-xml-schemas-and-dtds.html) | IDEA-119, IDEA-038 | Compare unresolved URL intention, Map External Resource dialog and errors. |
| [Register IntelliJ IDEA](https://www.jetbrains.com/help/idea/2026.3/register.html) | IDEA-001 | Compare first-run/Help entry, browser handoff, token form and result. |
| [Run/Debug configuration: XSLT](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-xslt.html) | IDEA-073, IDEA-114 | Compare config tabs and Run output. |
| [Run Kotlin interactively](https://www.jetbrains.com/help/idea/2026.3/run-kotlin-interactively.html) | IDEA-044, IDEA-049 | Compare New Scratch language chooser, run action and result. |
| [Scheduled Tasks](https://www.jetbrains.com/help/idea/2026.3/scheduled-tasks.html) | IDEA-055, IDEA-058, IDEA-114; IDEA-CAND-128-001 | Compare cron popup/inlay, Modify options toggle, gutter icon and breakpoint. |
| [Show Deployed Web Services dialog](https://www.jetbrains.com/help/idea/2026.3/show-deployed-web-services-dialog.html) | IDEA-068 | Compare dialog columns and refresh/server selection. |
| [Space](https://www.jetbrains.com/help/idea/2026.3/space.html) | IDEA-114 | Inspect plugin listing separately. |
| [Specify assembly descriptor references](https://www.jetbrains.com/help/idea/2026.3/specifying-assembly-descriptor-references.html) | IDEA-068 | Compare concrete linked Create Web application elements dialog; this page is conceptual. |
| [Struts 2](https://www.jetbrains.com/help/idea/2026.3/struts-2.html) | IDEA-068, IDEA-114 | Compare compatibility before any workflow claim. |
| [Struts](https://www.jetbrains.com/help/idea/2026.3/struts-framework.html) | IDEA-068, IDEA-114 | Compare plugin listing only. |
| [Template languages: Velocity and FreeMarker](https://www.jetbrains.com/help/idea/2026.3/template-data-languages.html) | IDEA-119, IDEA-114 | Compare tree mapping cells, wildcard dialog and reference quick fix. |
| [Terraform](https://www.jetbrains.com/help/idea/2026.3/terraform.html) | IDEA-100, IDEA-114 | Compare plugin gate, New file dialog, Ctrl+click target and tool output. |
| [Terragrunt](https://www.jetbrains.com/help/idea/2026.3/terragrunt.html) | IDEA-100, IDEA-114 | Compare path field and command result. |
| [TextMate](https://www.jetbrains.com/help/idea/2026.3/textmate.html) | IDEA-114 | Compare Add chooser, recognized bundle list and editor output. |
| [Touch bar support](https://www.jetbrains.com/help/idea/2026.3/touch-bar-support.html) | IDEA-113 | Mark Windows installation branch not applicable; no parity claim. |
| [Tutorial: Configure a generic task server](https://www.jetbrains.com/help/idea/2026.3/tutorial-configuring-generic-task-server.html) | IDEA-114, IDEA-112 | Compare server form, authentication, selector tabs and issue result. |
| [Tutorial: Deploy an AWS S3 bucket using Terraform](https://www.jetbrains.com/help/idea/2026.3/tutorial-deploy-s3-bucket-using-terraform.html) | IDEA-100, IDEA-114 | Compare project widget/New wizard, file template and run output. |
| [Tutorial: Structural search and replace in Kotlin](https://www.jetbrains.com/help/idea/2026.3/tutorial-structural-search-and-replace-in-kotlin.html) | IDEA-021, IDEA-044 | Compare pattern dialog, filter pane, Find results and saved inspection. |
| [Tutorial: Use IntellJ IDEA as default command-line merge tool](https://www.jetbrains.com/help/idea/2026.3/tutorial-use-idea-as-default-command-line-merge-tool.html) | IDEA-090, IDEA-092 | Compare CLI launch, merge dialog, Accept/Apply and Git status. |
| [Updating applications on application servers](https://www.jetbrains.com/help/idea/2026.3/updating-applications-on-application-servers.html) | IDEA-068, IDEA-073 | Compare Update menu, policy dialog, run config and server state. |

## 신규 요구사항 후보

- IDEA-CAND-128-001: Spring scheduled-method manual trigger and debugging flow ([공식 문서](https://www.jetbrains.com/help/idea/2026.3/scheduled-tasks.html))

이 검토는 공식 문서의 동작과 조건만 기록한다. IntelliJ 원본 설치본이나 Rocketbrain 설치본의 버튼·키·마우스 입력을 새로 확인하지 않았고, 소스 구현도 재판정하지 않았다. 원본·설치본 동일 입력 수락은 이번 40개 모두 **0**이다.

배포·Spring 예약 실행·XML·도구 설정의 문서상 화면 흐름을 읽고 진입점과 입력·결과 분기를 별도 관찰 단계로 남겼다.

`node scripts/build-idea-official-body-overlay-128.mjs --check`는 고유 주제·요구사항 ID·산출물 재생성을 검사한다. `--verify-live`를 더하면 현재 공식 Markdown 본문의 바이트 수와 SHA-256도 확인한다.
