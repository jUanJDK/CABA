const { z } = require('zod');
const { ecuadorDay } = require('../services/ecuadorDay');
const { locationError } = require('../services/location');

const pastDate = z.iso.date().refine((value) => value <= ecuadorDay(new Date()), 'La fecha no puede ser futura');

// Revisa cada pareja provincia/cantón y señala el cantón.
function checkLocations(pairs, options) {
  return (data, context) => {
    for (const [province, canton] of pairs) {
      const message = locationError(data[province], data[canton], options);
      if (message) context.addIssue({ code: 'custom', path: [canton], message });
    }
  };
}

module.exports = { pastDate, checkLocations };
