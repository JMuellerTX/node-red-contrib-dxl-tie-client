/**
 * @module DxlTieCertificateReputationChangeIn
 * @description Implementation of the
 * `dxl-tie-certificate-reputation-change in` node
 * @private
 */

'use strict'

var MessageUtils = require('@opendxl/node-red-contrib-dxl').MessageUtils
var tieClient = require('@opendxl/dxl-tie-client')
var TieClient = tieClient.TieClient

module.exports = function (RED) {
  /**
   * @classdesc Node which registers an event callback with the DXL client to
   * receive `certificate reputation` change events.
   * @param {Object} nodeConfig - Configuration data which the node uses.
   * @param {String} nodeConfig.client - Id of the DXL client configuration
   *   node that this node should be associated with.
   * @param {String} [nodeConfig.payloadType=obj] - Controls the data type for
   *   the reputation change event payload, set as `msg.payload`. If
   *   payloadType is 'bin', `msg.payload` is a raw binary Buffer. If payloadType
   *   is 'txt', `msg.payload` is a String (decoded as UTF-8). If payloadType
   *   is 'obj', is an Object (decoded as a JSON document from the original
   *   payload). If an error occurs when attempting to convert the binary
   *   Buffer of the payload into the desired data type, the current flow is
   *   halted with an error.
   * @private
   * @constructor
   */
  function TieCertificateReputationChangeInNode (nodeConfig) {
    RED.nodes.createNode(this, nodeConfig)

    /**
     * Handle to the DXL client node used to make requests to the DXL fabric.
     * @type {Client}
     * @private
     */
    this._client = RED.nodes.getNode(nodeConfig.client)

    /**
     * Controls the data type for the certificate reputation change event
     * payload.
     * @type {String}
     * @private
     */
    this._payloadType = nodeConfig.payloadType || 'obj'

    var node = this

    this.status({
      fill: 'red',
      shape: 'ring',
      text: 'node-red:common.status.disconnected'
    })

    if (this._client) {
      var closed = false
      var registrations = []
      var dxlClientAdapter = {
        addEventCallback: function (topic, cb) {
          var wrappedCb = function (event) {
            if (closed) {
              return
            }
            try {
              cb(event)
            } catch (e) {
              node.error('Error converting event to ' + node._payloadType +
                '. Error: ' + e.message + ', Payload: ' + event.payload,
                {payload: event.payload})
            }
          }
          registrations.push({topic: topic, cb: wrappedCb})
          node._client.addEventCallback(topic, wrappedCb)
        },
        removeEventCallback: function (topic, cb) {
          node._client.removeEventCallback(topic, cb)
        }
      }
      this._client.registerUserNode(this)
      var tieClient = new TieClient(dxlClientAdapter)
      var callback = function (repChangeObj) {
        if (closed) {
          return
        }
        var msg = {payload: MessageUtils.objectToReturnType(repChangeObj,
          node._payloadType)}
        node.send(msg)
      }
      tieClient.addCertificateReputationChangeCallback(callback)
      this.on('close', function (done) {
        closed = true
        registrations.forEach(function (reg) {
          node._client.removeEventCallback(reg.topic, reg.cb)
        })
        registrations.length = 0
        node._client.unregisterUserNode(node, done)
      })
      if (this._client.connected) {
        this.status({
          fill: 'green',
          shape: 'dot',
          text: 'node-red:common.status.connected'
        })
      }
    } else {
      this.error('Missing client configuration')
    }
  }

  RED.nodes.registerType('dxl-tie-certificate-reputation-change in',
    TieCertificateReputationChangeInNode)
}
