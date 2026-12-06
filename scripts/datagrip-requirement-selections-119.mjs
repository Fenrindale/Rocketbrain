const s = (slug, classification, entry, input, result, finding, relatedRequirementIds = [], interactionBranches = []) => ({
  slug:slug+'.html', classification, entry, input, result, finding,
  proposedRequirementIds:[], relatedRequirementIds, interactionBranches
});

export const selected = [
  s('big-data-tools-configuration', 'retired-plugin-reference',
    '2026.3 Help > Big Data Tools plugin',
    'Read compatibility and supported replacement plugin names.',
    'The all-in-one Big Data Tools plugin is marked unsupported after DataGrip 2026.2; Remote File Systems and Big Data Tools Core remain supported.',
    'This is a retirement/migration note. It cannot be counted as a current DataGrip 2026.3 action or Rocketbrain parity requirement.',
    ['DG-REQ-CAND-115-BIG-DATA-REMOTE-FILES','DG-NEW-PLUGIN-MANAGEMENT']),
  s('big-data-tools-flink', 'retired-plugin-reference',
    '2026.3 Help > Flink',
    'Read bundled-support and compatibility notice.',
    'Flink job submission/monitoring is not bundled and the Flink plugin is unsupported beyond DataGrip 2026.2.',
    'No current 2026.3 Flink job UI is documented here; do not create a feature candidate or claim it works.'),
  s('big-data-tools-metastore-core', 'retired-plugin-reference',
    '2026.3 Help > Metastore Core',
    'Read compatibility notice for Hive Metastore, AWS Glue, Hadoop YARN, Amazon EMR and Dataproc.',
    'The Metastore Core plugin is unsupported beyond DataGrip 2026.2 and its services are not bundled.',
    'A list of retired backends is not evidence of a current DataGrip connector or Rocketbrain requirement.'),
  s('big-data-tools-spark', 'retired-plugin-reference',
    '2026.3 Help > Spark',
    'Read compatibility notice for Spark application creation, submission and monitoring.',
    'Spark integration is not bundled and its plugin is unsupported beyond DataGrip 2026.2.',
    'The retired plugin page is excluded from current behavior acceptance.'),
  s('big-data-tools-zeppelin-notebooks', 'retired-plugin-reference',
    '2026.3 Help > Zeppelin',
    'Read compatibility notice for Zeppelin connection and notebooks.',
    'Zeppelin integration is not bundled and its plugin was last compatible with DataGrip 2023.3.',
    'This even older compatibility cutoff must not be generalized to the other Big Data Tools plugins.'),
  s('jetbrainsd', 'vendor-service-only',
    'JetBrains Toolbox or DataGrip startup; operating-system jetbrains:// URI',
    'Launch a supported JetBrains app or open its OAuth/SSH deep link.',
    'The user-level jetbrainsd forwards the local URI to Toolbox or an IDE; a newer bundled daemon updates only on initial launch.',
    'This service and URI namespace belong to JetBrains products. Rocketbrain deep-link or updater design needs its own contract, not a copied daemon requirement.',
    [], [
      {input:'Open jetbrains:// link while JetBrainsd is installed',result:'The local daemon forwards it to Toolbox or an IDE without opening external listener ports.'},
      {input:'First startup with a newer bundled daemon',result:'The JetBrains daemon bundle may update on that first startup only.'}
    ]),
  s('register', 'vendor-license-only',
    'DataGrip Welcome trial popup or Help > Register > Manage Licenses',
    'Choose JetBrains Account, activation code, license server, trial or eligible non-commercial option.',
    'The JetBrains product activates under its own terms or shows a relevant account/network/token recovery flow.',
    'JetBrains entitlement, pricing, license server and account login are not transferable requirements for the independent Rocketbrain application. No account action was performed.',
    [], [
      {input:'Help > Register > JetBrains Account, code or server',result:'A JetBrains license activates only when the corresponding entitlement and network conditions pass.'},
      {input:'Choose Non-commercial use',result:'A JetBrains Account and acceptance of its terms are required for that product-specific license.'},
      {input:'Browser callback unavailable > authorization-token fallback',result:'The user may copy a generated token link and enter the token in DataGrip.'}
    ])
];
