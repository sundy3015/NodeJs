process.on('message', (message) => {
    console.log('parent:', message);

    process.send?.({
        type: 'result',
        value: 200
    });
});