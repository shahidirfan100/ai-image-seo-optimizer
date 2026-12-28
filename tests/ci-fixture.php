<?php
// Run only in the disposable WordPress CI install.
if ( ! defined( 'WP_CLI' ) || ! WP_CLI ) { exit( 1 ); }
$owner = (int) getenv( 'AIISO_OWNER_IMAGE' );
$author = (int) getenv( 'AIISO_AUTHOR_IMAGE' );
$decorative = (int) getenv( 'AIISO_DECORATIVE_IMAGE' );
foreach ( array( $owner, $author, $decorative ) as $id ) {
    if ( ! wp_attachment_is_image( $id ) ) { WP_CLI::error( 'Fixture image was not imported.' ); }
}
update_post_meta( $owner, '_wp_attachment_image_alt', 'Editorial ALT' );
update_post_meta( $decorative, '_aiiso_decorative', 1 );
$url = wp_get_attachment_url( $owner );
$post = wp_insert_post( array(
    'post_title' => 'CI front-end ALT',
    'post_status' => 'publish',
    'post_content' => '<!-- wp:image {"id":' . $owner . '} --><figure class="wp-block-image"><img src="' . esc_url( $url ) . '" alt="Old block ALT" class="wp-image-' . $owner . '"/></figure><!-- /wp:image -->',
), true );
if ( is_wp_error( $post ) ) { WP_CLI::error( $post->get_error_message() ); }
update_option( 'aiiso_ci_fixture', array( 'owner' => $owner, 'author' => $author, 'decorative' => $decorative, 'post' => $post, 'url' => $url ), false );
if ( ! wp_next_scheduled( 'aiiso_daily_maintenance' ) ) { WP_CLI::error( 'Activation did not schedule maintenance.' ); }
if ( ! is_wp_error( AIISO_Provider::test( 'openrouter' ) ) || get_option( 'aiiso_ci_provider_calls' ) ) { WP_CLI::error( 'Unconfigured provider must fail without sending an image.' ); }
WP_CLI::success( 'Seeded test images and verified unconfigured provider.' );
