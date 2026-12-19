/**
 * @module DxlTieSetFileReputation
 * @description Implementation of the `dxl-tie-set-file-reputation` node
 * @private
 */

'use strict'

var NodeUtils = require('@opendxl/node-red-contrib-dxl').NodeUtils
var tieClient = require('@opendxl/dxl-tie-client')
var TieClient = tieClient.TieClient

module.exports = function (RED) {
  /**
   * @classdesc Node which sets the "Enterprise" reputation (`trust level`) of
   * a specified file (as identified by hashes).
   * @param {Object} nodeConfig - Configuration data which the node uses.
   * @param {String} nodeConfig.client - Id of the DXL client configuration
   *   node that this node should be associated with.
   * @param {Number} [nodeConfig.trustLevel] - New "trust level" for the
   *   file. If the value is empty, the trust level will be retrieved from the
   *   `msg.trustLevel` property in the input message.
   * @param {String} [nodeConfig.comment] - Comment to associate with the
   *   file. If the value is empty, the comment will be derived from the input
   *   message's `msg.comment` property.
   * @private
   * @constructor
   */
  function TieSetFileReputationNode (nodeConfig) {
    RED.nodes.createNode(this, nodeConfig)

    /**
     * Handle to the DXL client node used to make requests to the DXL fabric.
     * @type {Client}
     * @private
     */
    this._client = RED.nodes.getNode(nodeConfig.client)

    var node = this

    this.status({
      fill: 'red',
      shape: 'ring',
      text: 'node-red:common.status.disconnected'
    })

    if (this._client) {
      var closed = false
      this._client.registerUserNode(this)
      var tieClient = new TieClient(this._client.dxlClient)
      this.on('input', function (msg) {
        var hashes = NodeUtils.extractProperty(msg, 'hashes')
        var trustLevel = NodeUtils.valueToNumber(nodeConfig.trustLevel,
          NodeUtils.extractProperty(msg, 'trustLevel'))
        var fileName = NodeUtils.extractProperty(msg, 'fileName')
        var comment = NodeUtils.defaultIfEmpty(nodeConfig.comment,
          NodeUtils.extractProperty(msg, 'comment'))
        if (!hashes || typeof hashes !== 'object' ||
          Object.keys(hashes).length === 0) {
          node.error('hashes property was not specified', msg)
        } else if (typeof trustLevel !== 'number' || isNaN(trustLevel)) {
          node.error('trustLevel property was not specified or invalid', msg)
        } else if (!node._client.connected) {
          node.error('Unable to send request, not connected', msg)
        } else {
          try {
            tieClient.setFileReputation(
              function (error) {
                if (closed) {
                  return
                }
                if (error) {
                  node.error(error.message || String(error), msg)
                } else {
                  msg.payload = 'Succeeded'
                  node.send(msg)
                }
              },
              trustLevel,
              hashes,
              fileName,
              comment
            )
          } catch (err) {
            node.error(err.message || String(err), msg)
          }
        }
      })
      this.on('close', function (done) {
        closed = true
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

  RED.nodes.registerType('dxl-tie-set-file-reputation', TieSetFileReputationNode)
}
