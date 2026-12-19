/* jshint mocha: true */
'use strict'

var should = require('should')
var certRepInModule = require('../nodes/dxl-tie-certificate-reputation-change-in')
var fileDetInModule = require('../nodes/dxl-tie-file-detection-in')
var fileFirstInModule = require('../nodes/dxl-tie-file-first-instance-in')
var fileRepInModule = require('../nodes/dxl-tie-file-reputation-change-in')
var getFileRepModule = require('../nodes/dxl-tie-get-file-reputation')
var setFileRepModule = require('../nodes/dxl-tie-set-file-reputation')
var getFileRefsModule = require('../nodes/dxl-tie-get-file-first-references')
var setCertRepModule = require('../nodes/dxl-tie-set-certificate-reputation')
var getCertRefsModule = require('../nodes/dxl-tie-get-certificate-first-references')

function createMockRed (clientNode) {
  var types = {}
  return {
    nodes: {
      registerType: function (name, ctor) {
        types[name] = ctor
      },
      createNode: function (node, config) {
        var listeners = {}
        node.id = config.id || 'tie-node'
        node.errors = []
        node.sent = []
        node.on = function (event, fn) {
          listeners[event] = listeners[event] || []
          listeners[event].push(fn)
        }
        node.emit = function (event) {
          var args = Array.prototype.slice.call(arguments, 1)
          var list = listeners[event] || []
          list.forEach(function (fn) {
            fn.apply(node, args)
          })
        }
        node.status = function () {}
        node.error = function (err, msg) {
          node.errors.push({error: err, msg: msg})
        }
        node.send = function (msg) {
          node.sent.push(msg)
        }
      },
      getNode: function () {
        return clientNode
      }
    },
    getType: function (name) {
      return types[name]
    }
  }
}

function createMockClient (connected) {
  var callbacks = {}
  var requests = []
  return {
    connected: connected,
    callbacks: callbacks,
    requests: requests,
    dxlClient: {
      asyncRequest: function (req, cb) {
        requests.push({request: req, cb: cb})
      }
    },
    registerUserNode: function () {},
    unregisterUserNode: function (node, done) {
      if (done) {
        done()
      }
    },
    addEventCallback: function (topic, cb) {
      callbacks[topic] = callbacks[topic] || []
      callbacks[topic].push(cb)
    },
    removeEventCallback: function (topic, cb) {
      if (!callbacks[topic]) {
        return
      }
      var idx = callbacks[topic].indexOf(cb)
      if (idx !== -1) {
        callbacks[topic].splice(idx, 1)
      }
    }
  }
}

describe('dxl-tie nodes (offline)', function () {
  it('removes exact callback wrappers on close for all 4 event-in nodes', function () {
    var client = createMockClient(true)
    var RED = createMockRed(client)
    certRepInModule(RED)
    fileDetInModule(RED)
    fileFirstInModule(RED)
    fileRepInModule(RED)

    var entries = [
      {node: new (RED.getType('dxl-tie-certificate-reputation-change in'))({client: 'c1'}), topic: '/mcafee/event/tie/cert/repchange/broadcast'},
      {node: new (RED.getType('dxl-tie-file-detection in'))({client: 'c1'}), topic: '/mcafee/event/tie/file/detection'},
      {node: new (RED.getType('dxl-tie-file-first-instance in'))({client: 'c1'}), topic: '/mcafee/event/tie/file/firstinstance'},
      {node: new (RED.getType('dxl-tie-file-reputation-change in'))({client: 'c1'}), topic: '/mcafee/event/tie/file/repchange/broadcast'}
    ]

    entries.forEach(function (entry) {
      client.callbacks[entry.topic].length.should.equal(1)
      client.callbacks[entry.topic][0]({payload: Buffer.from('{bad json')})
      entry.node.errors.length.should.equal(1)
      entry.node.emit('close', function () {})
      client.callbacks[entry.topic].length.should.equal(0)
    })
  })

  it('supports SHA-256-only file reputation queries', function () {
    var client = createMockClient(true)
    var RED = createMockRed(client)
    getFileRepModule(RED)
    var node = new (RED.getType('dxl-tie-get-file-reputation'))({client: 'c1'})
    var sha256 = '414bb16b10ece2db2d8448cb9f313f80cb77c310ca0c19ee03c73cba0c16fedb'
    node.emit('input', {hashes: {sha256: sha256}})
    client.requests.length.should.equal(1)
    var payload = JSON.parse(client.requests[0].request.payload.toString('utf8'))
    payload.hashes.length.should.equal(1)
    payload.hashes[0].type.should.equal('sha256')
  })

  it('accepts trustLevel 0 (NOT_SET) and rejects missing/NaN trustLevel without throwing', function () {
    var client = createMockClient(true)
    var RED = createMockRed(client)
    setFileRepModule(RED)
    setCertRepModule(RED)

    var fileNode = new (RED.getType('dxl-tie-set-file-reputation'))({client: 'c1'})
    var sha256 = '414bb16b10ece2db2d8448cb9f313f80cb77c310ca0c19ee03c73cba0c16fedb'
    fileNode.emit('input', {hashes: {sha256: sha256}, trustLevel: 0})
    client.requests.length.should.equal(1)
    JSON.parse(client.requests[0].request.payload.toString('utf8')).trustLevel.should.equal(0)

    var badMsg = {hashes: {sha256: sha256}}
    fileNode.emit('input', badMsg)
    fileNode.errors.length.should.equal(1)
    should(fileNode.errors[0].msg).equal(badMsg)

    var certNode = new (RED.getType('dxl-tie-set-certificate-reputation'))({client: 'c1'})
    certNode.emit('input', {sha1: '6eae26db8c13182a7947982991b4321732cc3de2', trustLevel: 'not-a-number'})
    certNode.errors.length.should.equal(1)
  })

  it('validates empty hashes, queryLimit, and disconnected client', function () {
    var client = createMockClient(true)
    var RED = createMockRed(client)
    getFileRefsModule(RED)
    getCertRefsModule(RED)

    var fileRefsNode = new (RED.getType('dxl-tie-get-file-first-references'))({client: 'c1'})
    fileRefsNode.emit('input', {hashes: {}})
    fileRefsNode.errors.length.should.equal(1)
    fileRefsNode.emit('input', {hashes: {sha256: 'aa'}, queryLimit: 'bad'})
    fileRefsNode.errors.length.should.equal(2)

    client.connected = false
    var certRefsNode = new (RED.getType('dxl-tie-get-certificate-first-references'))({client: 'c1'})
    certRefsNode.emit('input', {sha1: '6eae26db8c13182a7947982991b4321732cc3de2'})
    certRefsNode.errors.length.should.equal(1)
    certRefsNode.errors[0].error.should.match(/not connected/)
  })
})
