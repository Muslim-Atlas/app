const { applyWorkRuntimeFix } = require('../../plugins/withWorkRuntimeFix');
const appConfig = require('../../app.config').default;

describe('withWorkRuntimeFix Expo config plugin', () => {
  it('injects the work-runtime-ktx exclusion right before dependencies {}', () => {
    const input = `android {
    namespace 'com.anonymous.MosqueMap'
}

dependencies {
    implementation("com.facebook.react:react-android")
}
`;
    const result = applyWorkRuntimeFix(input);
    expect(result).toContain("exclude group: 'androidx.work', module: 'work-runtime-ktx'");
    expect(result.indexOf('configurations.all')).toBeLessThan(result.indexOf('dependencies {'));
  });

  it('is idempotent when the exclusion already exists', () => {
    const input = `android {}
configurations.all {
    exclude group: 'androidx.work', module: 'work-runtime-ktx'
}
dependencies {}
`;
    const once = applyWorkRuntimeFix(input);
    const twice = applyWorkRuntimeFix(once);
    expect(once).toBe(input);
    expect(twice).toBe(input);
    expect(twice.match(/work-runtime-ktx/g)).toHaveLength(1);
  });

  it('appends the exclusion if dependencies {} is absent', () => {
    const input = "android {\n    compileSdk 35\n}\n";
    const result = applyWorkRuntimeFix(input);
    expect(result).toContain("exclude group: 'androidx.work', module: 'work-runtime-ktx'");
    expect(result.startsWith(input)).toBe(true);
  });

  it('registers ./plugins/withWorkRuntimeFix in app.config.js plugins', () => {
    expect(appConfig.expo.plugins).toContain('./plugins/withWorkRuntimeFix');
  });
});
