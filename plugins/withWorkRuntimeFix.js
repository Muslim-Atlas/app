const { withAppBuildGradle } = require('@expo/config-plugins');

const WORK_RUNTIME_FIX_BLOCK = `// Exclude the old standalone work-runtime-ktx — its classes are now merged
// into work-runtime 2.8+ and having both causes checkDuplicateClasses to fail.
configurations.all {
    exclude group: 'androidx.work', module: 'work-runtime-ktx'
}
`;

function applyWorkRuntimeFix(contents) {
  if (/module:\s*['"]work-runtime-ktx['"]/.test(contents)) {
    return contents;
  }

  const dependenciesMatch = contents.match(/^dependencies\s*\{/m);
  if (dependenciesMatch && dependenciesMatch.index !== undefined) {
    const idx = dependenciesMatch.index;
    return `${contents.slice(0, idx)}${WORK_RUNTIME_FIX_BLOCK}\n${contents.slice(idx)}`;
  }

  const separator = contents.endsWith('\n') ? '\n' : '\n\n';
  return `${contents}${separator}${WORK_RUNTIME_FIX_BLOCK}`;
}

function withWorkRuntimeFix(config) {
  return withAppBuildGradle(config, (cfg) => {
    cfg.modResults.contents = applyWorkRuntimeFix(cfg.modResults.contents);
    return cfg;
  });
}

withWorkRuntimeFix.applyWorkRuntimeFix = applyWorkRuntimeFix;

module.exports = withWorkRuntimeFix;
