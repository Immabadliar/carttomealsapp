export function demoEnabled(development: boolean, explicitMode: string | undefined) {
  return development && explicitMode === '1'
}
