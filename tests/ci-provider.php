<?php
// CI-only provider fixture; no requests are sent to the real inference services.
add_filter( 'pre_http_request', static function ( $pre, $args, $url ) {
    // WordPress core checks must be deterministic as well; return empty update inventories.
    if ( 'api.wordpress.org' === wp_parse_url( $url, PHP_URL_HOST ) ) {
        $path = (string) wp_parse_url( $url, PHP_URL_PATH );
        if ( 0 === strpos( $path, '/plugins/update-check/' ) || 0 === strpos( $path, '/themes/update-check/' ) || 0 === strpos( $path, '/core/version-check/' ) ) {
            return array( 'headers' => array(), 'body' => '{"plugins":{},"themes":{},"no_update":{},"translations":[],"offers":[]}', 'response' => array( 'code' => 200, 'message' => 'OK' ), 'cookies' => array(), 'filename' => null );
        }
    }
    if ( ! in_array( $url, array( 'https://openrouter.ai/api/v1/chat/completions', 'https://integrate.api.nvidia.com/v1/chat/completions' ), true ) ) {
        return $pre;
    }
    update_option( 'aiiso_ci_provider_calls', (int) get_option( 'aiiso_ci_provider_calls', 0 ) + 1, false );
    $payload = json_decode( $args['body'] ?? '', true );
    $image = $payload['messages'][0]['content'][1]['image_url']['url'] ?? '';
    if ( 'Bearer ci-fixture-only-key' !== ( $args['headers']['Authorization'] ?? '' ) || 0 !== strpos( $image, 'data:image/' ) || empty( $payload['model'] ) ) {
        return new WP_Error( 'aiiso_ci_invalid_payload', 'Synthetic request contract not satisfied.' );
    }
    $failed = 'error' === get_option( 'aiiso_ci_mode' );
    $result = $failed
        ? array( 'error' => array( 'message' => 'CI synthetic denial' ) )
        : array( 'choices' => array( array( 'message' => array( 'content' => wp_json_encode( array(
            'alt' => 'A synthetic blue square', 'title' => 'CI generated title',
            'caption' => 'A synthetic fixture.', 'description' => 'Square fixture for CI only.',
            'filename' => 'synthetic-blue-square', 'keywords' => array( 'square', 'blue' ),
        ) ) ) ) ) );
    return array(
        'headers' => array(), 'body' => wp_json_encode( $result ),
        'response' => array( 'code' => $failed ? 401 : 200, 'message' => $failed ? 'Unauthorized' : 'OK' ),
        'cookies' => array(), 'filename' => null,
    );
}, 10, 3 );
