/**
 * PhishGuard AI - Webpack Configuration
 * Builds Chrome Extension (Manifest V3) with TypeScript and WASM support
 */

const path = require('path');
const CopyPlugin = require('copy-webpack-plugin');

module.exports = (env, argv) => {
  const isProduction = argv.mode === 'production';

  return {
    mode: isProduction ? 'production' : 'development',
    devtool: isProduction ? false : 'inline-source-map',

    entry: {
      'background/background': './src/background/background.ts',
      'popup/popup': './popup/popup.ts',
      'content/content': './src/content/content.ts',
    },

    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: '[name].js',
      clean: true,
      module: true,
    },

    resolve: {
      extensions: ['.ts', '.js', '.wasm'],
      alias: {
        '@': path.resolve(__dirname, 'src'),
      },
    },

    module: {
      rules: [
        {
          test: /\.ts$/,
          use: 'ts-loader',
          exclude: /node_modules/,
        },
        {
          test: /\.wasm$/,
          type: 'webassembly/async',
        },
      ],
    },

    experiments: {
      asyncWebAssembly: true,
      syncWebAssembly: true,
    },

    plugins: [
      new CopyPlugin({
        patterns: [
          { from: 'manifest.json', to: 'manifest.json' },
          { from: 'popup/popup.html', to: 'popup/popup.html' },
          { from: 'assets', to: 'assets', noErrorOnMissing: true },
          { from: 'icons', to: 'icons', noErrorOnMissing: true },
          { from: 'src/qr/shorteners.json', to: 'shorteners.json' },
        ],
      }),
    ],

    optimization: {
      minimize: isProduction,
      splitChunks: false,
    },

    target: 'webworker',

    node: {
      global: false,
      __filename: false,
      __dirname: false,
    },
  };
};