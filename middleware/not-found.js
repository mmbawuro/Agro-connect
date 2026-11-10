function notFound(req, res) {
  res.status(404).type('text').send('Page not found');
}

module.exports = notFound;
