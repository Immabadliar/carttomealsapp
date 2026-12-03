const expo = require('eslint-config-expo/flat')
module.exports = [...expo, {ignores:['ios/**','supabase/**','dist/**','modules/**']}]
